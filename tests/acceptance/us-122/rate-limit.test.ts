// #122: 30 POST /api/builds from one client within 60 s, then the 31st is 429 rate_limited; another client IP is not
// limited. Runs against RATE_URL, a freshly started app used by no other test. Clients are loopback source addresses.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { makeImport } from '../support/importer.ts';
import { CLIENT_A, CLIENT_B, saveBuild } from '../support/builds-api.ts';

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

const BODY = {
  name: 'Duelist',
  server: 'europe',
  slots: { mainhand: { itemId: 'T4_MAIN_SWORD', quality: 2 }, head: { itemId: 'T4_HEAD_LEATHER_SET1', quality: 1 } },
};

test('the 31st POST from one client within 60 s is 429 rate_limited, and a different client IP is not limited', async () => {
  const app = process.env.RATE_URL;
  if (!app) throw new Error('RATE_URL is not set: the app did not start (see run.sh output)');
  const statuses: number[] = [];
  let last: any;
  for (let i = 0; i < 31; i++) {
    last = await saveBuild(app, BODY, CLIENT_A);
    statuses.push(last.status);
  }
  expect(statuses.slice(0, 30)).toEqual(Array(30).fill(201));
  expect(statuses[30]).toBe(429);
  expect(last.body?.code).toBe('rate_limited');
  expect(typeof last.body?.message).toBe('string');
  const other = await saveBuild(app, BODY, CLIENT_B);
  expect(other.status).toBe(201);
});

test('the rate limit is checked first: a limited client gets 429 even for an invalid body', async () => {
  const app = process.env.RATE_URL;
  if (!app) throw new Error('RATE_URL is not set: the app did not start (see run.sh output)');
  const r = await saveBuild(app, 'not json', CLIENT_A);
  expect(r.status).toBe(429);
  expect(r.body?.code).toBe('rate_limited');
});
