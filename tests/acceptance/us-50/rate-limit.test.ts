// #50: 30 track/untrack actions in a minute from one client, the 31st answers 429 with the translated message.
// Runs against RATE_URL, a freshly started app used by no other test.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { emptyDb, makeImport } from '../support/importer.ts';
import { postAction, rateLimitTexts } from '../support/market-watchlist.ts';

const url = process.env.DATABASE_URL ?? '';
let sql: Sql;
beforeAll(async () => {
  if (!url) throw new Error('DATABASE_URL is not set');
  sql = connect(url);
  await emptyDb(sql);
  expect((await makeImport(url)).code).toBe(0);
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});

test('after 30 track/untrack actions, the 31st answers 429 and the page shows the translated rate-limit message', async () => {
  const app = process.env.RATE_URL;
  if (!app) throw new Error('RATE_URL is not set: the app did not start (see run.sh output)');
  for (let i = 0; i < 30; i++) {
    const res = await postAction(app, i % 2 === 0 ? 'track' : 'untrack', 'T4_BAG');
    expect(res.status).toBe(303);
  }
  const last = await postAction(app, 'track', 'T4_BAG');
  expect(last.status).toBe(429);
  const texts = rateLimitTexts('en');
  expect(texts.length).toBeGreaterThan(0);
  expect(texts.some((s) => last.text.includes(s))).toBe(true);
});
