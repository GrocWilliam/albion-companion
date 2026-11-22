// #86: the 31st evaluate within 60 s from one client answers 429 rate_limited.
// Runs against RATE_URL, an app instance no other test sends requests to (database CRAFT_DB_URL, imported by
// evaluate.test.ts, which run.sh runs first; the import is idempotent so it is repeated here).
import { beforeAll, expect, test } from 'bun:test';
import { evaluateCraftOverHttp } from '../support/craft-api.ts';
import { makeImport } from '../support/importer.ts';

beforeAll(async () => {
  const url = process.env.CRAFT_DB_URL ?? '';
  if (!url) throw new Error('CRAFT_DB_URL is not set: run.sh could not start the test database');
  expect((await makeImport(url)).code).toBe(0);
}, 120_000);

test('given 30 evaluate requests within 60 s, the 31st answers 429 rate_limited', async () => {
  const app = process.env.RATE_URL;
  if (!app) throw new Error('RATE_URL is not set: the app did not start (see run.sh output)');
  const body = { itemId: 'T4_BAG', batches: 1, craftCity: 'Martlock', server: 'europe' };
  const statuses: number[] = [];
  let last: Awaited<ReturnType<typeof evaluateCraftOverHttp>> | undefined;
  for (let i = 0; i < 31; i++) {
    last = await evaluateCraftOverHttp(app, body);
    statuses.push(last.status);
  }
  expect(statuses.slice(0, 30)).toEqual(Array(30).fill(200));
  expect(statuses[30]).toBe(429);
  expect(last!.body.code).toBe('rate_limited');
  expect(typeof last!.body.message).toBe('string');
});
