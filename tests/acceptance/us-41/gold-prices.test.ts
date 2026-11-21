// #41 criteria on the gold_prices table of a migrated database: its columns and primary key, the unique, not-null and
// check constraints, and the rule that the web app never writes it. One database server from
// `bun scripts/test-db.ts serve` for the file, migrated to the latest migration.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import {
  columnsOf,
  connect,
  emptyTable,
  insertRow,
  primaryKeyColumns,
  serveTestDb,
  SQLSTATE,
  type ServedDb,
  type Sql,
} from '../support/db.ts';
import { ROOT } from '../support/repo.ts';

const MINUTES = 60_000;

let served: ServedDb | undefined;
let sql: Sql | undefined;
let setupError = '';

beforeAll(async () => {
  try {
    served = await serveTestDb();
    if (!served.url) throw new Error(`bun scripts/test-db.ts serve printed no DATABASE_URL line: "${served.firstLine}"`);
    sql = connect(served.url);
  } catch (e) {
    setupError = String(e);
  }
}, 2 * MINUTES);

afterAll(async () => {
  await sql?.end({ timeout: 5 });
  if (served && (await served.terminate(10_000)) === null) served.kill();
});

/** The migrated database; a setup failure is reported by every test. */
const db = (): Sql => {
  if (setupError || !sql) throw new Error(`test database setup failed: ${setupError}`);
  return sql;
};

describe('gold_prices on a migrated database', () => {
  test('given a migrated database, when its columns are read, then gold_prices has server text not null, ts timestamp with time zone not null and price integer not null', async () => {
    const columns = await columnsOf(db(), 'gold_prices');
    expect(columns.server).toEqual({ dataType: 'text', nullable: false });
    expect(columns.ts).toEqual({ dataType: 'timestamp with time zone', nullable: false });
    expect(columns.price).toEqual({ dataType: 'integer', nullable: false });
  });

  test('given a migrated database, when its primary key is read, then it is (server, ts)', async () => {
    expect(await primaryKeyColumns(db(), 'gold_prices')).toEqual(['server', 'ts']);
  });
});

describe('gold_prices constraints', () => {
  beforeEach(async () => {
    await emptyTable(db(), 'gold_prices');
  });

  // A valid gold_prices row; each test changes one column.
  const row = (changes: Record<string, unknown> = {}) => ({
    server: 'europe',
    ts: '2026-11-20T10:00:00Z',
    price: 5000,
    ...changes,
  });

  test('given a migrated database, when a row ("europe", "2026-11-20T10:00:00Z", 5000) is inserted twice, then the second insert fails with a unique violation', async () => {
    expect(await insertRow(db(), 'gold_prices', row())).toEqual({ ok: true });
    const second = await insertRow(db(), 'gold_prices', row());
    expect(second).toMatchObject({ ok: false, code: SQLSTATE.uniqueViolation });
  });

  test('given a migrated database, when a row with server mars is inserted, then it fails with a check violation', async () => {
    const r = await insertRow(db(), 'gold_prices', row({ server: 'mars' }));
    expect(r).toMatchObject({ ok: false, code: SQLSTATE.checkViolation });
  });

  test('given a migrated database, when a row with a null price is inserted, then it fails with a not-null violation', async () => {
    const r = await insertRow(db(), 'gold_prices', row({ price: null }));
    expect(r).toMatchObject({ ok: false, code: SQLSTATE.notNullViolation });
  });

  test('given a migrated database, rows with servers europe, west and east succeed', async () => {
    for (const server of ['europe', 'west', 'east']) {
      expect(await insertRow(db(), 'gold_prices', row({ server }))).toEqual({ ok: true });
    }
  });
});

describe('who writes gold_prices', () => {
  // Story rule: the collector is the only writer of gold_prices; the web app (src/) and the importer only read it.
  // A static check of the source, since no request or page is involved.
  const WRITE = /\.(insert|update|delete)\(\s*goldPrices\b|\b(insert\s+into|update|delete\s+from|truncate)\s+"?gold_prices\b/i;

  test('given the web app sources, no file inserts, updates or deletes gold_prices (only the collector writes it)', async () => {
    const offenders: string[] = [];
    for (const dir of ['src', 'importer']) {
      const glob = new Bun.Glob('**/*.{ts,js,svelte}');
      for await (const file of glob.scan({ cwd: join(ROOT, dir) })) {
        const text = await Bun.file(join(ROOT, dir, file)).text();
        if (WRITE.test(text)) offenders.push(`${dir}/${file}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
