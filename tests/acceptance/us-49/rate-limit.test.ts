// #49: the 31st PUT within a minute from one client is 429 rate_limited; GETs are never limited.
// Runs against RATE_URL, a freshly started app used by no other test.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { makeImport } from '../support/importer.ts';
import { addItem, getWatchlist } from '../support/watchlist.ts';

const url = process.env.DATABASE_URL ?? '';
let sql: Sql;
beforeAll(async () => {
  if (!url) throw new Error('DATABASE_URL is not set: run.sh could not start the test database');
  sql = connect(url);
  expect((await makeImport(url)).code).toBe(0);
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});

test('31 valid PUTs in a minute: the first 30 answer 200, the 31st 429 rate_limited; GET is still 200', async () => {
  const app = process.env.RATE_URL;
  if (!app) throw new Error('RATE_URL is not set: the app did not start (see run.sh output)');
  const statuses: number[] = [];
  let last: any;
  for (let i = 0; i < 31; i++) {
    last = await addItem(app, 'T4_BAG');
    statuses.push(last.status);
  }
  expect(statuses.slice(0, 30).every((s) => s === 200)).toBe(true);
  expect(statuses[30]).toBe(429);
  expect(last.body.code).toBe('rate_limited');
  for (let i = 0; i < 35; i++) expect((await getWatchlist(app)).status).toBe(200);
});
