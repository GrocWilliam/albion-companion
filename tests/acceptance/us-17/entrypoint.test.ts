// #17 criteria on docker/entrypoint.sh, started directly (CI has no Docker, so this stands in for running the image):
// START_POSTGRES=0, APP_DIR=<repo>, the test db's DATABASE_URL and PORT=<free port>, with the built app and bun on
// PATH. run.sh builds the app and starts the test db (DATABASE_URL); it is made empty and unmigrated here first.
// The second describe reuses the database the first one imported: the tests run in file order.
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { idsOf } from '../support/catalog.ts';
import { connect, type Sql } from '../support/db.ts';
import {
  freePort,
  importRunCount,
  makeUnmigrated,
  searchItemsAt,
  startEntrypoint,
  waitForHealth,
  type RunningEntrypoint,
} from '../support/deploy.ts';

const url = process.env.DATABASE_URL ?? '';
const SIXTY_SECONDS = 60_000;

let sql: Sql;
let running: RunningEntrypoint | undefined;

beforeAll(async () => {
  if (!url) throw new Error('DATABASE_URL is not set: run.sh could not start the test database');
  sql = connect(url);
  await makeUnmigrated(sql);
});
afterEach(async () => {
  await running?.stop();
  running = undefined;
});
afterAll(async () => {
  await running?.stop();
  await sql?.end({ timeout: 5 });
});

describe('given a built app and an empty unmigrated test db, when the entrypoint runs with START_POSTGRES=0', () => {
  test('within 60 s GET /health returns 200 {"status":"ok"}, /api/items?q=bag lists T4_BAG and data_runs has exactly 1 import row', async () => {
    const started = Date.now();
    running = startEntrypoint(url, await freePort());
    const health = await waitForHealth(running, SIXTY_SECONDS);
    expect(Date.now() - started).toBeLessThanOrEqual(SIXTY_SECONDS);
    expect(health?.status).toBe(200);
    expect(health?.body).toEqual({ status: 'ok' });

    const search = await searchItemsAt(running.base, 'bag');
    expect(search.status).toBe(200);
    expect(idsOf(search)).toContain('T4_BAG');

    expect(await importRunCount(sql)).toBe(1);
  }, 90_000);
});

describe('given that db already imported, when the entrypoint is stopped and started again the same way', () => {
  test('GET /health returns 200 within 60 s and data_runs still has exactly 1 import row', async () => {
    // Precondition from the previous test: the db holds one import.
    expect(await importRunCount(sql)).toBe(1);

    const started = Date.now();
    running = startEntrypoint(url, await freePort());
    const health = await waitForHealth(running, SIXTY_SECONDS);
    expect(Date.now() - started).toBeLessThanOrEqual(SIXTY_SECONDS);
    expect(health?.status).toBe(200);

    expect(await importRunCount(sql)).toBe(1);
  }, 90_000);
});
