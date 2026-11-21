// #4 criteria on the schema: make migrate, and the constraints of items, recipes, price_snapshots, watchlist and
// data_runs. One database server from `bun scripts/test-db.ts serve` for the whole file.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import {
  connect,
  findRow,
  insertRow,
  journalRowCount,
  journalTableName,
  publicTables,
  serveTestDb,
  SQLSTATE,
  type ServedDb,
  type Sql,
} from '../support/db.ts';
import { repo } from '../support/repo.ts';

const MINUTES = 60_000;

const SCHEMA_TABLES = [
  'builds',
  'data_runs',
  'game_constants',
  'gold_prices',
  'items',
  'locations',
  'price_history',
  'price_snapshots',
  'recipes',
  'watchlist',
];

let served: ServedDb | undefined;
let served_sql: Sql | undefined; // the served (migrated) database
let emptyUrl = ''; // a fresh, empty database on the same server, for make migrate
let empty_sql: Sql | undefined;
let setupError = '';

// Setup errors are reported by every test (each named after its criterion) instead of failing an unnamed hook.
beforeAll(async () => {
  try {
    served = await serveTestDb();
    if (!served.url) throw new Error(`bun scripts/test-db.ts serve printed no DATABASE_URL line: "${served.firstLine}"`);
    served_sql = connect(served.url);
    await served_sql`create database migrate_probe`;
    const u = new URL(served.url);
    u.pathname = '/migrate_probe';
    emptyUrl = u.toString();
    empty_sql = connect(emptyUrl);
  } catch (e) {
    setupError = String(e);
  }
}, 2 * MINUTES);

afterAll(async () => {
  await empty_sql?.end({ timeout: 5 });
  await served_sql?.end({ timeout: 5 });
  if (served && (await served.terminate(10_000)) === null) served.kill();
});

const ready = <T>(v: T | undefined): T => {
  if (setupError || v === undefined) throw new Error(`test database setup failed: ${setupError}`);
  return v;
};
/** The served database, migrated by scripts/test-db.ts. */
const db = () => ready(served_sql);
/** A fresh database on the same server, empty until make migrate runs. */
const emptyDb = () => ready(empty_sql);

const migrate = (url: string) => repo.make('migrate', { DATABASE_URL: url });

/** The public tables other than drizzle's journal. */
async function schemaTables(db: Sql): Promise<string[]> {
  const journal = await journalTableName(db);
  return (await publicTables(db)).filter((t) => t !== journal);
}

describe('make migrate', () => {
  let firstRun: Promise<{ code: number }> | undefined;
  const migrateOnce = () => (firstRun ??= migrate((emptyDb(), emptyUrl)));

  test(
    'given an empty database, make migrate exits 0 and the public schema has exactly the ten tables plus the journal',
    async () => {
      expect(await publicTables(emptyDb())).toEqual([]);
      const { code } = await migrateOnce();
      expect(code).toBe(0);
      expect(await schemaTables(emptyDb())).toEqual(SCHEMA_TABLES);
      expect(await journalRowCount(emptyDb())).toBeGreaterThan(0);
    },
    5 * MINUTES,
  );

  test(
    'given a migrated database, a second make migrate exits 0 and leaves the journal row count and table list unchanged',
    async () => {
      expect((await migrateOnce()).code).toBe(0);
      const journalBefore = await journalRowCount(emptyDb());
      const tablesBefore = await publicTables(emptyDb());
      expect(journalBefore).toBeGreaterThan(0);

      const { code } = await migrate((emptyDb(), emptyUrl));
      expect(code).toBe(0);
      expect(await journalRowCount(emptyDb())).toBe(journalBefore);
      expect(await publicTables(emptyDb())).toEqual(tablesBefore);
    },
    5 * MINUTES,
  );
});

// A valid items row; each test changes one column.
const item = (itemId: string, changes: Record<string, unknown> = {}) => ({
  item_id: itemId,
  tier: 4,
  enchantment: 0,
  category: 'weapon',
  names: { en: 'x', fr: null },
  search_names: { en: 'x', fr: 'x' },
  ...changes,
});

describe('items constraints', () => {
  test('an items row with tier 9 fails with a check violation', async () => {
    const r = await insertRow(db(), 'items', item('T9_TIER_PROBE', { tier: 9 }));
    expect(r).toMatchObject({ ok: false, code: SQLSTATE.checkViolation });
  });

  test('an items row with tier 0 fails with a check violation', async () => {
    const r = await insertRow(db(), 'items', item('T0_TIER_PROBE', { tier: 0 }));
    expect(r).toMatchObject({ ok: false, code: SQLSTATE.checkViolation });
  });

  test('an items row with enchantment 5 fails with a check violation', async () => {
    const r = await insertRow(db(), 'items', item('T4_ENCH5_PROBE', { enchantment: 5 }));
    expect(r).toMatchObject({ ok: false, code: SQLSTATE.checkViolation });
  });

  test('an items row with tier 4, enchantment 0 and names {"en":"x","fr":null} succeeds and its stats default to {}', async () => {
    const r = await insertRow(db(), 'items', item('T4_VALID_PROBE'));
    expect(r).toEqual({ ok: true });
    const row = await findRow(db(), 'items', 'item_id', 'T4_VALID_PROBE');
    expect(row?.names).toEqual({ en: 'x', fr: null });
    expect(row?.stats).toEqual({});
  });

  test('items rows at the bounds (tier 1, tier 8, enchantment 4) succeed', async () => {
    expect(await insertRow(db(), 'items', item('T1_BOUND_PROBE', { tier: 1 }))).toEqual({ ok: true });
    expect(await insertRow(db(), 'items', item('T8_BOUND_PROBE', { tier: 8 }))).toEqual({ ok: true });
    expect(await insertRow(db(), 'items', item('T4_ENCH4_PROBE', { enchantment: 4 }))).toEqual({ ok: true });
  });
});

describe('recipes constraints', () => {
  test('a recipes row referencing an unknown item_id fails with a foreign-key violation', async () => {
    const r = await insertRow(db(), 'recipes', {
      item_id: 'T4_NO_SUCH_ITEM',
      variant: 0,
      resources: [{ item_id: 'T4_PLANKS', count: 16 }],
    });
    expect(r).toMatchObject({ ok: false, code: SQLSTATE.foreignKeyViolation });
  });

  test('a recipes row referencing an existing item succeeds', async () => {
    expect(await insertRow(db(), 'items', item('T4_RECIPE_PROBE'))).toEqual({ ok: true });
    const r = await insertRow(db(), 'recipes', {
      item_id: 'T4_RECIPE_PROBE',
      variant: 0,
      resources: [{ item_id: 'T4_PLANKS', count: 16 }],
    });
    expect(r).toEqual({ ok: true });
  });
});

describe('price_snapshots, watchlist and data_runs constraints', () => {
  const ITEM = 'T4_PRICE_PROBE';
  const LOCATION = 'PROBE_CITY';

  // Given existing item and location rows (a setup failure is reported by each test).
  let rowsError = '';
  beforeAll(async () => {
    try {
      const i = await insertRow(db(), 'items', item(ITEM));
      const l = await insertRow(db(), 'locations', {
        location_id: LOCATION,
        names: { en: 'Probe City', fr: 'Ville sonde' },
        is_crafting_city: true,
      });
      if (!i.ok || !l.ok) rowsError = `could not create the item and location rows: ${JSON.stringify({ i, l })}`;
    } catch (e) {
      rowsError = String(e);
    }
  });
  /** The migrated database, once the item and location rows exist. */
  const dbWithRows = () => {
    if (rowsError) throw new Error(rowsError);
    return db();
  };

  // A valid price_snapshots row; each test changes one column. Distinct fetched_at keep primary keys apart.
  let n = 0;
  const snapshot = (changes: Record<string, unknown> = {}) => ({
    item_id: ITEM,
    location_id: LOCATION,
    quality: 1,
    server: 'europe',
    sell_price_min: 100,
    sell_price_max: 200,
    buy_price_min: 50,
    buy_price_max: 90,
    fetched_at: new Date(Date.UTC(2026, 0, 1, 0, 0, ++n)),
    ...changes,
  });

  test('a price_snapshots row with server asia fails', async () => {
    const r = await insertRow(dbWithRows(), 'price_snapshots', snapshot({ server: 'asia' }));
    expect(r).toMatchObject({ ok: false, code: SQLSTATE.checkViolation });
  });

  test('a price_snapshots row with quality 6 fails', async () => {
    const r = await insertRow(dbWithRows(), 'price_snapshots', snapshot({ quality: 6 }));
    expect(r).toMatchObject({ ok: false, code: SQLSTATE.checkViolation });
  });

  test('price_snapshots rows with servers europe, west, east and qualities 1 and 5 succeed', async () => {
    for (const server of ['europe', 'west', 'east']) {
      expect(await insertRow(dbWithRows(), 'price_snapshots', snapshot({ server }))).toEqual({ ok: true });
    }
    expect(await insertRow(dbWithRows(), 'price_snapshots', snapshot({ quality: 1 }))).toEqual({ ok: true });
    expect(await insertRow(dbWithRows(), 'price_snapshots', snapshot({ quality: 5 }))).toEqual({ ok: true });
  });

  test('a watchlist row with priority urgent fails', async () => {
    const r = await insertRow(dbWithRows(), 'watchlist', { item_id: ITEM, location_id: LOCATION, priority: 'urgent' });
    expect(r).toMatchObject({ ok: false, code: SQLSTATE.checkViolation });
  });

  test('a watchlist row without priority succeeds with priority normal', async () => {
    expect(await insertRow(dbWithRows(), 'watchlist', { item_id: ITEM, location_id: LOCATION })).toEqual({ ok: true });
    const row = await findRow(dbWithRows(), 'watchlist', 'item_id', ITEM);
    expect(row?.priority).toBe('normal');
  });

  test('a data_runs row with kind other fails', async () => {
    const r = await insertRow(dbWithRows(), 'data_runs', { kind: 'other', finished_at: new Date(), stats: {} });
    expect(r).toMatchObject({ ok: false, code: SQLSTATE.checkViolation });
  });

  test('data_runs rows with kind import and collector succeed', async () => {
    expect(await insertRow(dbWithRows(), 'data_runs', { kind: 'import', finished_at: new Date(), stats: {} })).toEqual({
      ok: true,
    });
    expect(await insertRow(dbWithRows(), 'data_runs', { kind: 'collector', finished_at: new Date(), stats: {} })).toEqual({
      ok: true,
    });
  });
});
