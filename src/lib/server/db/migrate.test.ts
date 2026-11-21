import { afterAll, beforeAll, expect, test } from 'bun:test';
import postgres from 'postgres';
import { startTestDb, type TestDb } from '../../../../scripts/test-db';
import { migrate } from './migrate';

const TABLES = [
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

let testDb: TestDb;
let sql: postgres.Sql;
beforeAll(async () => {
  testDb = await startTestDb(); // already migrated once
  sql = postgres(testDb.url, { max: 1, onnotice: () => {} });
}, 60_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
  await testDb?.stop();
});

const publicTables = async () =>
  (
    await sql<{ table_name: string }[]>`
      select table_name from information_schema.tables where table_schema = 'public' order by table_name`
  ).map((r) => r.table_name);
const journalCount = async () =>
  (await sql<{ n: number }[]>`select count(*)::int as n from drizzle.__drizzle_migrations`)[0].n;

test('a migrated database has every schema table and a journal', async () => {
  expect(await publicTables()).toEqual(TABLES);
  expect(await journalCount()).toBeGreaterThan(0);
});

test('migrating again changes nothing', async () => {
  const before = await journalCount();
  await migrate(testDb.url);
  expect(await journalCount()).toBe(before);
  expect(await publicTables()).toEqual(TABLES);
});

test('constraints: tier and enchantment checks, stats default, recipe foreign key', async () => {
  const names = sql.json({ en: 'x', fr: null });
  const search = sql.json({ en: 'x', fr: 'x' });
  await expect(
    sql`insert into items (item_id, tier, names, search_names) values ('T9', 9, ${names}, ${search})`,
  ).rejects.toMatchObject({ code: '23514' });
  await expect(
    sql`insert into items (item_id, tier, enchantment, names, search_names) values ('E5', 4, 5, ${names}, ${search})`,
  ).rejects.toMatchObject({ code: '23514' });
  await sql`insert into items (item_id, tier, names, search_names) values ('T4_OK', 4, ${names}, ${search})`;
  const [row] = await sql`select stats, enchantment from items where item_id = 'T4_OK'`;
  expect(row).toEqual({ stats: {}, enchantment: 0 });
  await expect(
    sql`insert into recipes (item_id, variant, resources) values ('NOPE', 0, ${sql.json([])})`,
  ).rejects.toMatchObject({ code: '23503' });
});
