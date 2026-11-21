// #42 criteria: the build/collector binary's configuration errors, logging, database failure and signal handling.
// Needs build/collector (run.sh builds it) and a migrated test database (DATABASE_URL from run.sh).
import { afterAll, describe, expect, test } from 'bun:test';
import {
  closedPortDatabaseUrl,
  errorLines,
  parseJsonObject,
  runCollector,
  startCollector,
} from '../support/collector.ts';

const databaseUrl = process.env.DATABASE_URL ?? '';
afterAll(() => {});

test('given a migrated test database and COLLECTOR_ONCE=1, when build/collector runs, then it exits 0 within 10 s and logs JSON lines', async () => {
  expect(databaseUrl).not.toBe('');
  const run = await runCollector({ DATABASE_URL: databaseUrl, COLLECTOR_ONCE: '1' }, 10_000);
  expect(run.timedOut).toBe(false);
  expect(run.code).toBe(0);
  expect(run.lines.length).toBeGreaterThan(0);
  for (const line of run.lines) {
    const obj = parseJsonObject(line);
    expect(obj).not.toBeNull();
    expect(typeof obj!.level).toBe('string');
    expect(typeof obj!.msg).toBe('string');
  }
}, 20_000);

describe('given an invalid setting, when build/collector runs, then it exits 1 with one JSON ERROR line naming it', () => {
  const cases: [string, Record<string, string>][] = [
    ['AODP_SERVERS', { AODP_SERVERS: 'mars' }],
    ['AODP_MAX_RPM', { AODP_MAX_RPM: 'abc' }],
    ['AODP_MAX_RPM', { AODP_MAX_RPM: '0' }],
    ['COLLECTOR_CLOCK_SCALE', { COLLECTOR_CLOCK_SCALE: '0' }],
  ];
  for (const [name, env] of cases) {
    test(`${JSON.stringify(env)}`, async () => {
      const run = await runCollector({ ...env, COLLECTOR_ONCE: '1' }, 10_000);
      expect(run.timedOut).toBe(false);
      expect(run.code).toBe(1);
      const errors = errorLines(run);
      expect(errors.length).toBe(1);
      expect(JSON.stringify(errors[0])).toContain(name);
    }, 20_000);
  }
});

test('given DATABASE_URL pointing at a closed port and COLLECTOR_ONCE=1, when build/collector runs, then it exits 1 within 40 s with a JSON ERROR line', async () => {
  const run = await runCollector({ DATABASE_URL: await closedPortDatabaseUrl(), COLLECTOR_ONCE: '1' }, 40_000);
  expect(run.timedOut).toBe(false);
  expect(run.code).toBe(1);
  expect(errorLines(run).length).toBeGreaterThanOrEqual(1);
}, 50_000);

test('given a migrated test database and no COLLECTOR_ONCE/COLLECTOR_PASSES, when build/collector receives SIGTERM after 2 s, then it exits 0 within 5 s', async () => {
  expect(databaseUrl).not.toBe('');
  const c = startCollector({ DATABASE_URL: databaseUrl });
  await Bun.sleep(2000);
  expect(c.isRunning()).toBe(true);
  c.sigterm();
  expect(await c.exit(5000)).toBe(0);
}, 20_000);
