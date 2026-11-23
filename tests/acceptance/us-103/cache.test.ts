// #103: with PRICE_CACHE_SECONDS=120 a second identical request is served from the cache (CACHE_URL).
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { getGaps } from '../support/gaps.ts';
import { clearSnapshots, hoursAgo, seedSnapshot } from '../support/prices.ts';

let sql: Sql;
beforeAll(() => {
  if (!process.env.GAPS_DB_URL) throw new Error('GAPS_DB_URL is not set');
  sql = connect(process.env.GAPS_DB_URL);
});
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});

test('given the cache on, a new Caerleon snapshot does not change a repeated request', async () => {
  const app = process.env.CACHE_URL;
  if (!app) throw new Error('CACHE_URL is not set');
  const t = hoursAgo(1);
  await clearSnapshots(sql);
  await seedSnapshot(sql, { city: 'Martlock', sell: 1000, sellDate: t });
  await seedSnapshot(sql, { city: 'Caerleon', buy: 1300, buyDate: t });
  const first = await getGaps(app, 'item=T4_BAG&server=europe');
  expect(first.status).toBe(200);
  expect(first.items[0].margin).toBe(196);
  await seedSnapshot(sql, { city: 'Caerleon', buy: 1600, buyDate: new Date(), fetchedAt: new Date() });
  const second = await getGaps(app, 'item=T4_BAG&server=europe');
  expect(second.body).toEqual(first.body);
});
