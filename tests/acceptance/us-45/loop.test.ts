// #45 criteria: priorities, the pass loop, the shared rate limits and retention of build/collector, run against the
// fake AODP (tests/acceptance/support/aodp.ts) and a migrated test database with the fixture dumps imported.
// Go's internal packages (pass.Due, pass.Loop, store.Retain) cannot be imported from outside the collector module, so
// every criterion is checked through the collector binary: its env vars, its exit code, its stdout, the fake's
// requests and the database rows.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import {
  maxRequestsInWindow,
  requestsNaming,
  requestsOf,
  startFakeAodp,
  type FakeAodp,
  type FakeRequest,
} from '../support/aodp.ts';
import {
  collectorRuns,
  connect,
  insertSyntheticItems,
  locationIds,
  passFinishedLines,
  passStartTimes,
  removeItemsWithPrefix,
  resetPriceData,
  runCollector,
  seedSnapshots,
  snapshotTimes,
  startCollector,
  watchInEveryCity,
  watchManyInEveryCity,
  type CollectorRun,
} from '../support/collector.ts';
import { makeImport } from '../support/importer.ts';
import { ROOT } from '../support/repo.ts';

const databaseUrl = process.env.DATABASE_URL ?? '';
const sql = connect(databaseUrl);
const SYNTH = 'T4_SYNTH_LOOP_';
const LOW_ITEM = 'T4_METALBAR'; // imported from the fixture dumps

beforeAll(async () => {
  const imported = await makeImport(databaseUrl, join(ROOT, 'tests', 'fixtures', 'dumps'));
  if (imported.code !== 0) throw new Error(`make import failed:\n${imported.stdout}\n${imported.stderr}`);
}, 120_000);
afterAll(async () => {
  await removeItemsWithPrefix(sql, SYNTH);
  await sql.end({ timeout: 5 });
});

const fakeEnv = (fake: FakeAodp) => ({ DATABASE_URL: databaseUrl, AODP_BASE_URL_EUROPE: fake.url });

describe('given T4_BAG (high), T5_MAIN_SWORD (normal) and T4_METALBAR (low) watched, COLLECTOR_PASSES=6, COLLECTOR_PASS_SECONDS=10, COLLECTOR_CLOCK_SCALE=60', () => {
  let fake: FakeAodp;
  let run: CollectorRun;

  beforeAll(async () => {
    await removeItemsWithPrefix(sql, SYNTH);
    await resetPriceData(sql);
    await watchInEveryCity(sql, 'T4_BAG', 'high');
    await watchInEveryCity(sql, 'T5_MAIN_SWORD', 'normal');
    await watchInEveryCity(sql, LOW_ITEM, 'low');
    fake = startFakeAodp();
    try {
      run = await runCollector(
        { ...fakeEnv(fake), COLLECTOR_PASSES: '6', COLLECTOR_PASS_SECONDS: '10', COLLECTOR_CLOCK_SCALE: '60' },
        40_000,
      );
    } finally {
      fake.stop();
    }
  }, 60_000);

  test('when the collector runs against the fake, then it exits 0', () => {
    expect(run.timedOut).toBe(false);
    expect(run.code).toBe(0);
  });

  test('then T4_BAG appears in 6 prices requests, T5_MAIN_SWORD in 2 (passes 1 and 4) and the low item in 1 (pass 1)', () => {
    expect(requestsNaming(fake, 'T4_BAG', 'prices').length).toBe(6);
    expect(requestsNaming(fake, 'T5_MAIN_SWORD', 'prices').length).toBe(2);
    expect(requestsNaming(fake, LOW_ITEM, 'prices').length).toBe(1);
    // Pass k is the k-th prices request naming T4_BAG (high: every pass, one batch per pass).
    const bagPasses = requestsNaming(fake, 'T4_BAG', 'prices');
    const passOf = (r: FakeRequest) => bagPasses.indexOf(r) + 1;
    expect(requestsNaming(fake, 'T5_MAIN_SWORD', 'prices').map(passOf)).toEqual([1, 4]);
    expect(requestsNaming(fake, LOW_ITEM, 'prices').map(passOf)).toEqual([1]);
  });

  test('then Run requests only due items: history (3 scales) names T4_BAG in 18 requests, T5_MAIN_SWORD in 6 and the low item in 3', () => {
    expect(requestsNaming(fake, 'T4_BAG', 'history').length).toBe(18);
    expect(requestsNaming(fake, 'T5_MAIN_SWORD', 'history').length).toBe(6);
    expect(requestsNaming(fake, LOW_ITEM, 'history').length).toBe(3);
  });

  test('then data_runs has 6 collector rows', async () => {
    expect((await collectorRuns(sql)).length).toBe(6);
  });

  test('then passes start every 10 simulated seconds: pass 6 starts at least 5 intervals (50 s on the collector clock) after pass 1', () => {
    // Pass starts come from the collector's own log (not from when requests reached the fake), so load cannot skew them.
    const starts = passStartTimes(run.lines);
    expect(starts.length).toBe(6);
    expect(starts[5] - starts[0]).toBeGreaterThanOrEqual(5 * 10_000 - 500);
  });

  test('when stdout is read, then each of the 6 passes has a JSON line with msg "pass finished" and the fields requests, snapshots, history, gold, skippedBatches', () => {
    const lines = passFinishedLines(run.lines);
    expect(lines.length).toBe(6);
    for (const line of lines)
      for (const field of ['requests', 'snapshots', 'history', 'gold', 'skippedBatches'])
        expect(typeof line[field]).toBe('number');
  });
});

describe('given COLLECTOR_ONCE=1 and COLLECTOR_PASSES=0', () => {
  beforeEach(async () => {
    await removeItemsWithPrefix(sql, SYNTH);
    await resetPriceData(sql);
    await watchInEveryCity(sql, 'T4_BAG', 'high');
  });

  test('when the collector runs, then it runs exactly one pass and exits 0', async () => {
    const fake = startFakeAodp();
    let run: CollectorRun;
    try {
      run = await runCollector(
        { ...fakeEnv(fake), COLLECTOR_ONCE: '1', COLLECTOR_PASSES: '0', COLLECTOR_PASS_SECONDS: '1' },
        30_000,
      );
    } finally {
      fake.stop();
    }
    expect(run.timedOut).toBe(false);
    expect(run.code).toBe(0);
    expect((await collectorRuns(sql)).length).toBe(1);
    expect(passFinishedLines(run.lines).length).toBe(1);
    expect(requestsOf(fake, 'prices').length).toBe(1);
  }, 40_000);
});

describe('given 300 synthetic watched items, AODP_SERVERS=europe,west,east on the fake, AODP_MAX_RPM=10, AODP_MAX_PER_5MIN=40, COLLECTOR_PASS_SECONDS=10, COLLECTOR_CLOCK_SCALE=60', () => {
  const ids = Array.from({ length: 300 }, (_, i) => SYNTH + String(i).padStart(6, '0'));

  beforeEach(async () => {
    await removeItemsWithPrefix(sql, SYNTH);
    await resetPriceData(sql);
    await insertSyntheticItems(sql, ids);
    await watchManyInEveryCity(sql, ids, 'high');
  });

  test('when the collector runs for 10 real seconds and then gets SIGTERM, then no 0.95 s window has more than 10 requests, no 4.95 s window more than 40, the fake got at least 40 and the collector exits 0 within 5 s', async () => {
    const fake = startFakeAodp();
    try {
      const c = startCollector({
        DATABASE_URL: databaseUrl,
        AODP_SERVERS: 'europe,west,east',
        AODP_BASE_URL_EUROPE: fake.url,
        AODP_BASE_URL_WEST: fake.url,
        AODP_BASE_URL_EAST: fake.url,
        AODP_MAX_RPM: '10',
        AODP_MAX_PER_5MIN: '40',
        COLLECTOR_PASS_SECONDS: '10',
        COLLECTOR_CLOCK_SCALE: '60',
      });
      await Bun.sleep(10_000); // the criterion's 10 real seconds (10 simulated minutes)
      expect(c.isRunning()).toBe(true);
      c.sigterm();
      expect(await c.exit(5000)).toBe(0);
    } finally {
      fake.stop();
    }
    expect(maxRequestsInWindow(fake, 950)).toBeLessThanOrEqual(10);
    expect(maxRequestsInWindow(fake, 4950)).toBeLessThanOrEqual(40);
    expect(fake.requests.length).toBeGreaterThanOrEqual(40);
  }, 60_000);
});

describe('given the collector running without a pass limit', () => {
  beforeEach(async () => {
    await removeItemsWithPrefix(sql, SYNTH);
    await resetPriceData(sql);
    await watchInEveryCity(sql, 'T4_BAG', 'high');
  });

  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    test(`when it receives ${signal} after its first pass, then it exits with code 0 within 5 s`, async () => {
      const fake = startFakeAodp();
      try {
        const c = startCollector({ ...fakeEnv(fake), COLLECTOR_PASS_SECONDS: '300' });
        expect(await c.waitForPasses(1, 30_000)).toBe(true);
        expect(c.isRunning()).toBe(true);
        if (signal === 'SIGTERM') c.sigterm();
        else c.sigint();
        expect(await c.exit(5000)).toBe(0);
      } finally {
        fake.stop();
      }
    }, 45_000);
  }
});

// ---- retention ----

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MIN = 60_000;

/** Whether retention is due for a pass starting at `t`: at or after 03:00 UTC (the date is new to the process). */
const atOrAfter3Utc = (t: number) => new Date(t).getUTCHours() >= 3;
const utcDate = (t: number) => new Date(t).toISOString().slice(0, 10);

/** The seeded fetched_at values of one key, relative to `now`, grouped by what retention does to them. */
function seededRows(now: number) {
  const hour20 = Math.floor((now - 20 * DAY) / HOUR) * HOUR;
  const hour2 = Math.floor((now - 2 * DAY) / HOUR) * HOUR;
  const sameHour20 = [hour20 + 10 * MIN, hour20 + 20 * MIN, hour20 + 30 * MIN];
  const otherHours20 = [hour20 - 2 * HOUR + 5 * MIN, hour20 - 4 * HOUR + 5 * MIN];
  const sameHour2 = [hour2 + 10 * MIN, hour2 + 20 * MIN];
  const thirteenMonths = [now - 395 * DAY];
  const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b);
  return {
    all: sorted([...sameHour20, ...otherHours20, ...sameHour2, ...thirteenMonths]),
    // The latest row of the same-hour group, the two other 20-day-old rows, both 2-day-old rows; 13-month row gone.
    afterRetention: sorted([sameHour20[2], ...otherHours20, ...sameHour2]),
  };
}

describe('given seeded price_snapshots for one key (item not watched, so passes only fetch gold)', () => {
  let key: { itemId: string; locationId: string; quality: number; server: string };

  beforeEach(async () => {
    await removeItemsWithPrefix(sql, SYNTH);
    await resetPriceData(sql);
    key = { itemId: 'T4_BAG', locationId: (await locationIds(sql))[0], quality: 2, server: 'europe' };
  });

  test('when one pass runs, then at or after 03:00 UTC the 20-day-old same-hour group keeps only its latest row, the other 20-day-old and both 2-day-old rows remain and the 13-month-old row is gone; before 03:00 UTC all seeded rows remain', async () => {
    const now = Date.now();
    const seeded = seededRows(now);
    await seedSnapshots(sql, key, seeded.all);
    expect(await snapshotTimes(sql, key)).toEqual(seeded.all);
    const fake = startFakeAodp();
    let run: CollectorRun;
    const before = Date.now();
    try {
      run = await runCollector({ ...fakeEnv(fake), COLLECTOR_ONCE: '1' }, 40_000);
    } finally {
      fake.stop();
    }
    const after = Date.now();
    expect(run.timedOut).toBe(false);
    expect(run.code).toBe(0);
    const remaining = await snapshotTimes(sql, key);
    if (atOrAfter3Utc(before) === atOrAfter3Utc(after) && utcDate(before) === utcDate(after)) {
      expect(remaining).toEqual(atOrAfter3Utc(before) ? seeded.afterRetention : seeded.all);
    } else {
      // The pass straddled 03:00 or midnight UTC: its start time decides, and it is not observable from here.
      expect([JSON.stringify(seeded.all), JSON.stringify(seeded.afterRetention)]).toContain(JSON.stringify(remaining));
    }
  }, 60_000);

  test('given retention ran, when a second pass runs in the same process on the same UTC date, then the remaining seeded rows are unchanged', async () => {
    const now = Date.now();
    const seeded = seededRows(now);
    await seedSnapshots(sql, key, seeded.all);
    const fake = startFakeAodp();
    let afterFirst: number[];
    const before = Date.now();
    try {
      const c = startCollector({ ...fakeEnv(fake), COLLECTOR_PASSES: '2', COLLECTOR_PASS_SECONDS: '3' });
      expect(await c.waitForPasses(1, 30_000)).toBe(true);
      afterFirst = await snapshotTimes(sql, key);
      expect(await c.exit(30_000)).toBe(0);
      expect(passFinishedLines(c.lines()).length).toBe(2);
    } finally {
      fake.stop();
    }
    const after = Date.now();
    const afterSecond = await snapshotTimes(sql, key);
    expect(afterSecond).toEqual(afterFirst);
    if (atOrAfter3Utc(before) && atOrAfter3Utc(after) && utcDate(before) === utcDate(after))
      expect(afterSecond).toEqual(seeded.afterRetention);
  }, 60_000);
});
