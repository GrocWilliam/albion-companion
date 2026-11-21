// #46 criteria on docker/entrypoint.sh started directly (CI has no Docker, so this stands in for the image): the
// built app, a migrated test db with the fixture dumps imported, START_POSTGRES=0 and the fake AODP. No network.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { goldRequests, startFakeAodp, type FakeAodp } from '../support/aodp.ts';
import { connect, resetPriceData, watchInEveryCity } from '../support/collector.ts';
import {
  copyAppWithoutCollector,
  freePort,
  removeDir,
  startEntrypoint,
  waitForHealth,
  type RunningEntrypoint,
} from '../support/deploy.ts';
import { getHealth } from '../support/health.ts';
import { makeImport } from '../support/importer.ts';
import { ROOT } from '../support/repo.ts';

const url = process.env.DATABASE_URL ?? '';
const SIXTY_SECONDS = 60_000;
const sql = connect(url);

let fake: FakeAodp;
let running: RunningEntrypoint | undefined;
let appCopy: string | undefined;

async function until(condition: () => boolean | Promise<boolean>, ms: number): Promise<boolean> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (await condition()) return true;
    await Bun.sleep(250);
  }
  return await condition();
}

const collectorRunCount = async () =>
  (await sql`select count(*)::int as n from data_runs where kind = 'collector'`)[0].n as number;

beforeAll(async () => {
  if (!url) throw new Error('DATABASE_URL is not set: run.sh could not start the test database');
  const imported = await makeImport(url, join(ROOT, 'tests', 'fixtures', 'dumps'));
  if (imported.code !== 0) throw new Error(`make import failed:\n${imported.stdout}\n${imported.stderr}`);
}, 120_000);
beforeEach(async () => {
  await resetPriceData(sql);
  await watchInEveryCity(sql, 'T4_BAG');
  fake = startFakeAodp();
});
afterEach(async () => {
  await running?.stop();
  running = undefined;
  fake.stop();
  if (appCopy) removeDir(appCopy);
  appCopy = undefined;
});
afterAll(async () => {
  await sql.end({ timeout: 5 });
});

const env = (extra: Record<string, string> = {}) => ({ AODP_BASE_URL_EUROPE: fake.url, ...extra });

describe('given COLLECTOR_ENABLED=1 and T4_BAG watched, when the entrypoint runs', () => {
  test('/health answers 200 within 60 s, the fake receives a gold request and a collector data_runs row appears', async () => {
    running = startEntrypoint(url, await freePort(), env({ COLLECTOR_ENABLED: '1' }));
    const health = await waitForHealth(running, SIXTY_SECONDS);
    expect(health?.status).toBe(200);
    expect(await until(() => goldRequests(fake).length > 0, SIXTY_SECONDS)).toBe(true);
    expect(await until(async () => (await collectorRunCount()) > 0, SIXTY_SECONDS)).toBe(true);
  }, 200_000);
});

describe('given COLLECTOR_ENABLED=0, when the entrypoint runs', () => {
  test('/health answers 200 within 60 s and the fake receives no request in the following 10 s', async () => {
    running = startEntrypoint(url, await freePort(), env({ COLLECTOR_ENABLED: '0' }));
    const health = await waitForHealth(running, SIXTY_SECONDS);
    expect(health?.status).toBe(200);
    await Bun.sleep(10_000);
    expect(fake.requests.length).toBe(0);
    expect(await collectorRunCount()).toBe(0);
  }, 100_000);
});

describe('given COLLECTOR_ENABLED=1 and AODP_SERVERS=mars (the collector exits 1 at once)', () => {
  test('the output says "collector exited with 1" and /health still answers 200 for the next 10 s', async () => {
    running = startEntrypoint(url, await freePort(), env({ COLLECTOR_ENABLED: '1', AODP_SERVERS: 'mars' }));
    expect((await waitForHealth(running, SIXTY_SECONDS))?.status).toBe(200);
    expect(await until(() => running!.output().includes('collector exited with 1'), 30_000)).toBe(true);
    const until10 = Date.now() + 10_000;
    while (Date.now() < until10) {
      expect(running.exited()).toBe(false);
      expect((await getHealth(running.base)).status).toBe(200);
      await Bun.sleep(1000);
    }
  }, 120_000);
});

describe('given an APP_DIR copy of the built app without build/collector, when the entrypoint runs with COLLECTOR_ENABLED=1', () => {
  test('its output says the collector binary was not found and /health answers 200 within 60 s', async () => {
    appCopy = copyAppWithoutCollector();
    running = startEntrypoint(url, await freePort(), env({ COLLECTOR_ENABLED: '1', APP_DIR: appCopy }));
    const health = await waitForHealth(running, SIXTY_SECONDS);
    expect(health?.status).toBe(200);
    expect(running.output()).toContain('collector binary not found');
    expect(fake.requests.length).toBe(0);
  }, 100_000);
});
