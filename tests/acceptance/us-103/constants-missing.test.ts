// #103: without market_tax_standard the gaps answer 500 constants_missing (NOCONST_URL, own database).
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { getGaps } from '../support/gaps.ts';
import { makeImport } from '../support/importer.ts';
import { hoursAgo, seedSnapshot } from '../support/prices.ts';

const url = process.env.CONST_DB_URL ?? '';
let sql: Sql;
beforeAll(async () => {
  if (!url) throw new Error('CONST_DB_URL is not set');
  sql = connect(url);
  const imp = await makeImport(url);
  expect(imp.code).toBe(0);
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});

test('given game_constants without market_tax_standard, the gaps answer 500 constants_missing', async () => {
  const app = process.env.NOCONST_URL;
  if (!app) throw new Error('NOCONST_URL is not set');
  await sql`delete from game_constants where key = 'market_tax_standard'`;
  await seedSnapshot(sql, { city: 'Martlock', sell: 1000, sellDate: hoursAgo(1) });
  await seedSnapshot(sql, { city: 'Caerleon', buy: 1300, buyDate: hoursAgo(1) });
  const r = await getGaps(app, 'item=T4_BAG');
  expect(r.status).toBe(500);
  expect(r.body.code).toBe('constants_missing');
  expect(typeof r.body.message).toBe('string');
});
