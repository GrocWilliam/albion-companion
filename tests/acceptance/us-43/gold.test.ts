// #43 criteria: the collector's gold pass against a fake AODP serving tests/fixtures/aodp/.
import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { startFakeAodp, goldFixture, goldRequests } from '../support/aodp.ts';
import {
  collectorRuns,
  connect,
  freePort,
  goldCount,
  goldRows,
  parseJsonObject,
  resetCollectorData,
  runCollector,
} from '../support/collector.ts';

const databaseUrl = process.env.DATABASE_URL ?? '';
const sql = connect(databaseUrl);
afterAll(() => sql.end({ timeout: 5 }));
beforeEach(() => resetCollectorData(sql));

const pass = (env: Record<string, string>, ms = 30_000) =>
  runCollector({ DATABASE_URL: databaseUrl, COLLECTOR_ONCE: '1', ...env }, ms);

function expectJsonLines(lines: string[]) {
  expect(lines.length).toBeGreaterThan(0);
  for (const line of lines) {
    const o = parseJsonObject(line);
    expect(o).not.toBeNull();
    expect(typeof o!.level).toBe('string');
    expect(typeof o!.msg).toBe('string');
  }
}

describe('given the fake AODP serving the fixtures', () => {
  test('when the collector runs, then it exits 0, asks for gold.json?count=24 with gzip and stores the fixture points', async () => {
    const fake = startFakeAodp();
    try {
      const run = await pass({ AODP_BASE_URL_EUROPE: fake.url });
      expect(run.timedOut).toBe(false);
      expect(run.code).toBe(0);
      const gold = goldRequests(fake);
      expect(gold.length).toBe(1);
      expect(gold[0].query.count).toBe('24');
      expect(gold[0].headers['accept-encoding']).toContain('gzip');
      const fixture = goldFixture();
      expect(fixture.length).toBeGreaterThanOrEqual(24);
      expect(await goldRows(sql, 'europe')).toEqual([...fixture].sort((a, b) => a.ts - b.ts));
      expect(await goldCount(sql)).toBe(fixture.length);
    } finally {
      fake.stop();
    }
  }, 40_000);

  test('when the pass is read in data_runs, then there is exactly one collector row with the pass stats', async () => {
    const fake = startFakeAodp();
    try {
      await pass({ AODP_BASE_URL_EUROPE: fake.url });
      expect(await collectorRuns(sql)).toEqual([
        { requests: 1, snapshots: 0, history: 0, gold: goldFixture().length, skippedBatches: 0 },
      ]);
    } finally {
      fake.stop();
    }
  }, 40_000);

  test('when the same pass runs again, then the gold_prices count is unchanged and the new row has gold: 0', async () => {
    const fake = startFakeAodp();
    try {
      await pass({ AODP_BASE_URL_EUROPE: fake.url });
      const before = await goldCount(sql);
      await pass({ AODP_BASE_URL_EUROPE: fake.url });
      expect(await goldCount(sql)).toBe(before);
      const runs = await collectorRuns(sql);
      expect(runs.length).toBe(2);
      expect(runs[1].gold).toBe(0);
    } finally {
      fake.stop();
    }
  }, 60_000);

  test('when AODP_SERVERS=europe,west, then gold_prices has the fixture points for both servers', async () => {
    const fake = startFakeAodp();
    try {
      const run = await pass({ AODP_SERVERS: 'europe,west', AODP_BASE_URL_EUROPE: fake.url, AODP_BASE_URL_WEST: fake.url });
      expect(run.code).toBe(0);
      const expected = [...goldFixture()].sort((a, b) => a.ts - b.ts);
      expect(await goldRows(sql, 'europe')).toEqual(expected);
      expect(await goldRows(sql, 'west')).toEqual(expected);
    } finally {
      fake.stop();
    }
  }, 40_000);

  test('when the gold file is empty, then it exits 0, gold_prices is empty and the row has gold: 0', async () => {
    const fake = startFakeAodp({ goldFile: 'empty.json' });
    try {
      const run = await pass({ AODP_BASE_URL_EUROPE: fake.url });
      expect(run.code).toBe(0);
      expect(await goldCount(sql)).toBe(0);
      const runs = await collectorRuns(sql);
      expect(runs.length).toBe(1);
      expect(runs[0].gold).toBe(0);
    } finally {
      fake.stop();
    }
  }, 40_000);

  test('when stdout is read, then every line is a JSON object with level and msg', async () => {
    const fake = startFakeAodp();
    try {
      const run = await pass({ AODP_BASE_URL_EUROPE: fake.url });
      expectJsonLines(run.lines);
    } finally {
      fake.stop();
    }
  }, 40_000);
});

describe('given AODP failing', () => {
  test('when the first two requests get 429 (real clock), then it retries after 2 s and 4 s and writes the gold', async () => {
    const fake = startFakeAodp({ failFirst: 2, failStatus: 429 });
    try {
      const run = await pass({ AODP_BASE_URL_EUROPE: fake.url }, 40_000);
      expect(run.code).toBe(0);
      const gold = goldRequests(fake);
      expect(gold.length).toBe(3);
      expect(gold[1].at - gold[0].at).toBeGreaterThanOrEqual(2000 - 100);
      expect(gold[2].at - gold[1].at).toBeGreaterThanOrEqual(4000 - 100);
      expect(await goldCount(sql)).toBe(goldFixture().length);
      expect((await collectorRuns(sql))[0].skippedBatches).toBe(0);
      expectJsonLines(run.lines);
    } finally {
      fake.stop();
    }
  }, 60_000);

  test('when every request gets 503 (scale 60), then 5 gold requests, exit 0, nothing stored, skippedBatches 1 and a WARN/ERROR line', async () => {
    const fake = startFakeAodp({ failFirst: 1000, failStatus: 503 });
    try {
      const run = await pass({ AODP_BASE_URL_EUROPE: fake.url, COLLECTOR_CLOCK_SCALE: '60' });
      expect(run.timedOut).toBe(false);
      expect(run.code).toBe(0);
      expect(goldRequests(fake).length).toBe(5);
      expect(await goldCount(sql)).toBe(0);
      const runs = await collectorRuns(sql);
      expect(runs.length).toBe(1);
      expect(runs[0].skippedBatches).toBe(1);
      const warn = run.lines
        .map(parseJsonObject)
        .filter((o) => o && (o.level === 'WARN' || o.level === 'ERROR') && /skip/i.test(JSON.stringify(o)));
      expect(warn.length).toBeGreaterThanOrEqual(1);
      expectJsonLines(run.lines);
    } finally {
      fake.stop();
    }
  }, 40_000);

  test('when AODP answers 400, then exactly 1 gold request and skippedBatches 1', async () => {
    const fake = startFakeAodp({ failFirst: 1000, failStatus: 400 });
    try {
      const run = await pass({ AODP_BASE_URL_EUROPE: fake.url, COLLECTOR_CLOCK_SCALE: '60' });
      expect(run.code).toBe(0);
      expect(goldRequests(fake).length).toBe(1);
      const runs = await collectorRuns(sql);
      expect(runs.length).toBe(1);
      expect(runs[0].skippedBatches).toBe(1);
      expect(await goldCount(sql)).toBe(0);
    } finally {
      fake.stop();
    }
  }, 40_000);

  test('when the base URL is a closed port (scale 60), then it exits 0 with skippedBatches 1 and a collector row', async () => {
    const port = await freePort();
    const run = await pass({ AODP_BASE_URL_EUROPE: `http://127.0.0.1:${port}`, COLLECTOR_CLOCK_SCALE: '60' });
    expect(run.timedOut).toBe(false);
    expect(run.code).toBe(0);
    const runs = await collectorRuns(sql);
    expect(runs.length).toBe(1);
    expect(runs[0].skippedBatches).toBe(1);
    expect(await goldCount(sql)).toBe(0);
    expectJsonLines(run.lines);
  }, 40_000);
});
