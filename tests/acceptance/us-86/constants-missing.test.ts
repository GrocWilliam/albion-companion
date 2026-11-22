// #86: with items imported but game_constants empty, a valid evaluate answers 500 constants_missing.
// Runs against NOCONST_URL, an app on its own database (CONST_DB_URL), so the other tests keep their constants.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { clearConstants, evaluateCraftOverHttp } from '../support/craft-api.ts';
import { connect, type Sql } from '../support/db.ts';
import { makeImport } from '../support/importer.ts';

const url = process.env.CONST_DB_URL ?? '';
let sql: Sql;
beforeAll(async () => {
  if (!url) throw new Error('CONST_DB_URL is not set: run.sh could not start the test database');
  sql = connect(url);
  const imp = await makeImport(url);
  if (imp.code !== 0) console.error(imp.stdout, imp.stderr);
  expect(imp.code).toBe(0);
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});

test('given an empty game_constants (items imported), a valid evaluate answers 500 constants_missing', async () => {
  const app = process.env.NOCONST_URL;
  if (!app) throw new Error('NOCONST_URL is not set: the app did not start (see run.sh output)');
  await clearConstants(sql);
  const r = await evaluateCraftOverHttp(app, { itemId: 'T4_BAG', batches: 1, craftCity: 'Martlock', server: 'europe' });
  expect(r.status).toBe(500);
  expect(r.body.code).toBe('constants_missing');
  expect(typeof r.body.message).toBe('string');
  expect(r.body.message.length).toBeGreaterThan(0);
});
