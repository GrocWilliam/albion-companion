// #41 criteria on make migrate (an empty database; a database migrated to 0000 that holds imported items; a second
// run) and on scripts/test-db.ts startTestDb(). One database server from `bun scripts/test-db.ts serve` for the file;
// each database is created on it.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { startTestDb } from '../../../scripts/test-db.ts';
import {
  connect,
  createDatabase,
  hasJournal,
  journalRowCount,
  journalTableName,
  migrateUpTo,
  publicTables,
  rowCount,
  serveTestDb,
  type ServedDb,
  type Sql,
} from '../support/db.ts';
import { makeImport } from '../support/importer.ts';
import { repo } from '../support/repo.ts';

const MINUTES = 60_000;

const TEN_TABLES = [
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
let serverUrl = '';
let setupError = '';

// Setup errors are reported by every test (each named after its criterion) instead of failing an unnamed hook.
beforeAll(async () => {
  try {
    served = await serveTestDb();
    if (!served.url) throw new Error(`bun scripts/test-db.ts serve printed no DATABASE_URL line: "${served.firstLine}"`);
    serverUrl = served.url;
  } catch (e) {
    setupError = String(e);
  }
}, 2 * MINUTES);

afterAll(async () => {
  if (served && (await served.terminate(10_000)) === null) served.kill();
}, 30_000);

const server = (): string => {
  if (setupError || !serverUrl) throw new Error(`test database setup failed: ${setupError}`);
  return serverUrl;
};

/** The public tables other than drizzle's journal. */
async function schemaTables(sql: Sql): Promise<string[]> {
  const journal = await journalTableName(sql);
  return (await publicTables(sql)).filter((t) => t !== journal);
}

describe('make migrate on an empty database', () => {
  test(
    'given an empty database, when make migrate runs, then it exits 0 and the public schema has exactly the ten tables plus the journal',
    async () => {
      const url = await createDatabase(server(), 'gold_empty');
      const sql = connect(url);
      try {
        expect(await publicTables(sql)).toEqual([]);
        const { code } = await repo.make('migrate', { DATABASE_URL: url });
        expect(code).toBe(0);
        expect(await schemaTables(sql)).toEqual(TEN_TABLES);
        expect(await hasJournal(sql)).toBe(true);
        expect(await journalRowCount(sql)).toBeGreaterThan(0);
      } finally {
        await sql.end({ timeout: 5 });
      }
    },
    5 * MINUTES,
  );
});

describe('make migrate on a database migrated to 0000 that holds imported items', () => {
  // Given: a database migrated only to 0000_init, filled by the importer from tests/fixtures/dumps.
  let upgradeUrl = '';
  let upgradeSql: Sql | undefined;
  let itemsBefore = -1;
  let setupFailure = '';
  let firstRun: Promise<{ code: number }> | undefined;

  beforeAll(async () => {
    try {
      upgradeUrl = await createDatabase(server(), 'gold_upgrade');
      await migrateUpTo(upgradeUrl, '0000_init');
      const imported = await makeImport(upgradeUrl);
      if (imported.code !== 0) throw new Error(`make import exited ${imported.code}: ${imported.stderr}`);
      upgradeSql = connect(upgradeUrl);
      itemsBefore = await rowCount(upgradeSql, 'items');
      if (itemsBefore <= 0) throw new Error('the importer loaded no items into the 0000 database');
    } catch (e) {
      setupFailure = String(e);
    }
  }, 5 * MINUTES);

  afterAll(async () => {
    await upgradeSql?.end({ timeout: 5 });
  }, 30_000);

  const ready = (): Sql => {
    if (setupFailure || !upgradeSql) throw new Error(`0000 database setup failed: ${setupFailure}`);
    return upgradeSql;
  };
  /** The first make migrate on the 0000 database (memoized: the second test checks what it left behind). */
  const migrateOnce = () => (firstRun ??= repo.make('migrate', { DATABASE_URL: upgradeUrl }));

  test(
    'given a database migrated only to 0000 holding imported items, when make migrate runs, then it exits 0, gold_prices exists and the items row count is unchanged',
    async () => {
      const sql = ready();
      expect(await schemaTables(sql)).not.toContain('gold_prices');
      const { code } = await migrateOnce();
      expect(code).toBe(0);
      expect(await schemaTables(sql)).toContain('gold_prices');
      expect(await rowCount(sql, 'items')).toBe(itemsBefore);
    },
    5 * MINUTES,
  );

  test(
    'given that database after its make migrate, when make migrate runs again, then it exits 0 and applies nothing',
    async () => {
      const sql = ready();
      expect((await migrateOnce()).code).toBe(0);
      expect(await schemaTables(sql)).toContain('gold_prices'); // the first run left the new table in place
      const journalBefore = await journalRowCount(sql);
      const tablesBefore = await publicTables(sql);
      expect(journalBefore).toBeGreaterThan(0);

      const { code } = await repo.make('migrate', { DATABASE_URL: upgradeUrl });
      expect(code).toBe(0);
      expect(await journalRowCount(sql)).toBe(journalBefore);
      expect(await publicTables(sql)).toEqual(tablesBefore);
    },
    5 * MINUTES,
  );
});

describe('scripts/test-db.ts startTestDb()', () => {
  test(
    'given scripts/test-db.ts startTestDb(), when it returns, then the database already has gold_prices',
    async () => {
      const { url, stop } = await startTestDb();
      const sql = connect(url);
      try {
        expect(await publicTables(sql)).toContain('gold_prices');
      } finally {
        await sql.end({ timeout: 5 });
        await stop();
      }
    },
    5 * MINUTES,
  );
});
