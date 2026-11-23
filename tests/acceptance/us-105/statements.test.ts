// #105: rankCrafts issues a fixed number of statements, whatever the number of items in the category. Called directly
// (STMT_DB_URL, own database; run.sh sets PRICE_CACHE_SECONDS=0 so each run is a cache miss) with a postgres.js
// client whose `debug` callback counts statements.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { Sql } from '../support/db.ts';
import { countRankingStatements, seedCraftableCategory, type RankingQuery } from '../support/ranking.ts';
import { openImportedDb } from './given.ts';

let sql: Sql;
beforeAll(async () => {
  sql = await openImportedDb('STMT_DB_URL');
  await seedCraftableCategory(sql, 'zzfifty', 50);
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});

const query = (category: string): RankingQuery => ({
  category,
  craftCity: 'Martlock',
  sort: 'profit',
  focus: false,
  premium: false,
  buyStrategy: 'instant',
  sellStrategy: 'instant',
  lang: 'en',
  limit: 20,
  offset: 0,
});

test('rankCrafts on bags (5 items) and on a category of 50 craftable items issues the same number of statements', async () => {
  const [bags, fifty] = await countRankingStatements(process.env.STMT_DB_URL!, [query('bags'), query('zzfifty')]);
  expect(bags.outcome.ok).toBe(true);
  expect(bags.outcome.total).toBe(5);
  expect(fifty.outcome.ok).toBe(true);
  expect(fifty.outcome.total).toBe(50);
  expect(bags.statements).toBeGreaterThan(0);
  expect(fifty.statements).toBe(bags.statements);
});
