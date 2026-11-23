// #105: with PRICE_CACHE_SECONDS=120 (CACHE_URL, own database CACHE_DB_URL) the full sorted ranking is cached: a
// price change does not show in a repeated request, nor in another page of it.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { Sql } from '../support/db.ts';
import { seedSnapshot } from '../support/prices.ts';
import { getRanking, rankedRow } from '../support/ranking.ts';
import { appUrl, openImportedDb } from './given.ts';

let sql: Sql;
beforeAll(async () => {
  sql = await openImportedDb('CACHE_DB_URL');
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});

test('given the cache on, after a T4_BAG price change the same request (and another offset) still shows the first prices', async () => {
  const app = appUrl('CACHE_URL');
  const query = { category: 'bags', craftCity: 'Martlock', sort: 'profit' };
  const first = await getRanking(app, query);
  expect(first.status).toBe(200);
  expect(first.items.length).toBe(5);
  expect(rankedRow(first, 'T4_BAG')!.profitPerBatch).not.toBeNull();

  const now = new Date();
  await seedSnapshot(sql, { itemId: 'T4_BAG', city: 'Martlock', buy: 50_000, buyDate: now, sell: 52_000, sellDate: now, fetchedAt: now });

  const second = await getRanking(app, query);
  expect(second.status).toBe(200);
  expect(second.body).toEqual(first.body);

  const paged = await getRanking(app, { ...query, offset: 1 });
  expect(paged.status).toBe(200);
  expect(paged.body.total).toBe(5);
  expect(paged.items).toEqual(first.items.slice(1));
});
