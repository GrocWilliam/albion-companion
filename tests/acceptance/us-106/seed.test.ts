// #106 criterion 1: seedRanking fills the database with the category the ranking load test needs.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { connect, serveTestDb, type Sql } from '../support/db.ts';
import { makeImport } from '../support/importer.ts';
import {
  CRAFTING_CITIES,
  itemsMissingCities,
  itemsWithBadRecipe,
  seedRanking,
  seededItemCount,
} from '../support/ranking-load.ts';

let served: Awaited<ReturnType<typeof serveTestDb>>;
let sql: Sql;

beforeAll(async () => {
  served = await serveTestDb();
  if (!served.url) throw new Error('no test database');
  expect((await makeImport(served.url)).code).toBe(0);
  sql = connect(served.url);
  await seedRanking(served.url, 2000, 'ranking_load');
}, 120_000);

afterAll(async () => {
  await sql?.end({ timeout: 5 });
  await served?.terminate(20_000);
  served?.kill();
}, 60_000);

test('given the fixture import, when seedRanking runs, then items holds 2000 rows of category ranking_load', async () => {
  expect(await seededItemCount(sql)).toBe(2000);
});

test('given the seed, then each item has a variant-0 recipe of 2 or 3 resources that exist in items', async () => {
  expect(await itemsWithBadRecipe(sql)).toBe(0);
});

test('given the seed, then each item has a quality-1 snapshot in each of the 7 crafting cities', async () => {
  expect(CRAFTING_CITIES).toHaveLength(7);
  expect(await itemsMissingCities(sql, 'price_snapshots')).toBe(0);
});

test('given the seed, then each item has a scale-24 history row in each of the 7 crafting cities', async () => {
  expect(await itemsMissingCities(sql, 'price_history')).toBe(0);
});
