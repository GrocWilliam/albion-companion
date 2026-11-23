// #105: without a required craft constant the ranking answers 500 constants_missing (NOCONST_URL, own database).
import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { Sql } from '../support/db.ts';
import { getRanking } from '../support/ranking.ts';
import { appUrl, openImportedDb } from './given.ts';

let sql: Sql;
beforeAll(async () => {
  sql = await openImportedDb('NOCONST_DB_URL');
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});

test('given game_constants without rrr_base, the ranking of bags answers 500 constants_missing', async () => {
  await sql`delete from game_constants where key = 'rrr_base'`;
  const r = await getRanking(appUrl('NOCONST_URL'), { category: 'bags', craftCity: 'Martlock' });
  expect(r.status).toBe(500);
  expect(r.body?.code).toBe('constants_missing');
  expect(typeof r.body.message).toBe('string');
  expect(r.body.message.length).toBeGreaterThan(0);
});
