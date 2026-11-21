// #44 criteria: the collector's price snapshots and histories for watched items, against the fake AODP
// (tests/acceptance/support/aodp.ts serving tests/fixtures/aodp/) and a migrated database with the fixture dumps imported.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import {
  aodpDate,
  copyFixtures,
  goldFixture,
  historyFixture,
  pricesFixture,
  queryList,
  removeFixtureCopy,
  requestedIds,
  requestKind,
  requestsOf,
  setFixturePrice,
  startFakeAodp,
  type FakeAodpOptions,
} from '../support/aodp.ts';
import {
  collectorRuns,
  connect,
  goldCount,
  historyRows,
  insertSyntheticItems,
  locationIds,
  priceRowCount,
  removeItemsWithPrefix,
  resetPriceData,
  runCollector,
  snapshotRows,
  watchInEveryCity,
  watchlistCount,
} from '../support/collector.ts';
import { makeImport } from '../support/importer.ts';
import { ROOT } from '../support/repo.ts';

const databaseUrl = process.env.DATABASE_URL ?? '';
const sql = connect(databaseUrl);
const SYNTH = 'T4_SYNTH_ITEM_'; // 14 characters + 6 digits = 20-character ids

beforeAll(async () => {
  const imported = await makeImport(databaseUrl, join(ROOT, 'tests', 'fixtures', 'dumps'));
  if (imported.code !== 0) throw new Error(`make import failed:\n${imported.stdout}\n${imported.stderr}`);
}, 120_000);
afterAll(() => sql.end({ timeout: 5 }));
beforeEach(async () => {
  await removeItemsWithPrefix(sql, SYNTH);
  await resetPriceData(sql);
});

const pass = (fakeUrl: string, env: Record<string, string> = {}) =>
  runCollector({ DATABASE_URL: databaseUrl, COLLECTOR_ONCE: '1', AODP_BASE_URL_EUROPE: fakeUrl, ...env }, 40_000);

/** Runs one pass against a fake AODP started with `opts`; returns the run and the fake's requests. */
async function passWithFake(opts: FakeAodpOptions = {}, env: Record<string, string> = {}) {
  const fake = startFakeAodp(opts);
  try {
    const run = await pass(fake.url, env);
    return { run, fake };
  } finally {
    fake.stop();
  }
}

const nullIfZero = (n: number) => (n === 0 ? null : n);
const nullIfNoDate = (s: string) => (s.startsWith('0001-01-01') ? null : aodpDate(s));

/** The snapshot fields expected for every T4_BAG row of prices.json. */
function expectedBagSnapshots() {
  return pricesFixture()
    .filter((r) => r.item_id === 'T4_BAG')
    .map((r) => ({
      itemId: r.item_id,
      locationId: r.city,
      quality: r.quality,
      server: 'europe',
      sellPriceMin: nullIfZero(r.sell_price_min),
      sellPriceMinDate: nullIfNoDate(r.sell_price_min_date),
      sellPriceMax: nullIfZero(r.sell_price_max),
      sellPriceMaxDate: nullIfNoDate(r.sell_price_max_date),
      buyPriceMin: nullIfZero(r.buy_price_min),
      buyPriceMinDate: nullIfNoDate(r.buy_price_min_date),
      buyPriceMax: nullIfZero(r.buy_price_max),
      buyPriceMaxDate: nullIfNoDate(r.buy_price_max_date),
    }));
}

/** The history rows expected for T4_BAG at one scale. */
function expectedBagHistory(scale: 1 | 6 | 24) {
  return historyFixture(scale)
    .filter((h) => h.item_id === 'T4_BAG')
    .flatMap((h) =>
      h.data.map((d) => ({
        itemId: 'T4_BAG',
        locationId: h.location,
        quality: h.quality,
        server: 'europe',
        scale,
        ts: aodpDate(d.timestamp),
        avgPrice: nullIfZero(d.avg_price),
        itemCount: d.item_count,
      })),
    );
}

const byKey = <T extends { locationId: string; quality: number }>(rows: T[]) =>
  [...rows].sort((a, b) => (a.locationId + '|' + a.quality + '|' + JSON.stringify(a)).localeCompare(b.locationId + '|' + b.quality + '|' + JSON.stringify(b)));

const BAG_HISTORY_TOTAL = () => [1, 6, 24].reduce((n, s) => n + expectedBagHistory(s as 1 | 6 | 24).length, 0);

describe('given a migrated, imported database with T4_BAG watched in the 8 cities (priority normal)', () => {
  beforeEach(async () => {
    await watchInEveryCity(sql, 'T4_BAG', 'normal');
  });

  test('when the collector runs, then it exits 0 and price_snapshots has one row per (location, quality) of prices.json for T4_BAG, server europe, one fetched_at, the 8 cities, 0 and 0001-01-01 as null', async () => {
    expect(await watchlistCount(sql, 'T4_BAG')).toBe(8);
    const { run } = await passWithFake();
    expect(run.timedOut).toBe(false);
    expect(run.code).toBe(0);
    const rows = await snapshotRows(sql, 'T4_BAG');
    const expected = expectedBagSnapshots();
    expect(rows.length).toBe(expected.length);
    expect(byKey(rows.map(({ fetchedAt: _, ...r }) => r))).toEqual(byKey(expected));
    expect(new Set(rows.map((r) => r.server))).toEqual(new Set(['europe']));
    expect(new Set(rows.map((r) => r.fetchedAt)).size).toBe(1);
    expect([...new Set(rows.map((r) => r.locationId))].sort()).toEqual(await locationIds(sql));
    // The fixture does have zero prices and 0001-01-01 dates for T4_BAG, and they are null in the table.
    expect(rows.some((r) => r.buyPriceMin === null && r.buyPriceMinDate === null)).toBe(true);
  }, 60_000);

  test('when that pass ran, then price_history matches history-1/6/24.json for T4_BAG, gold_prices has the fixture rows and the collector row counts the rows written', async () => {
    const { run } = await passWithFake();
    expect(run.code).toBe(0);
    const history = await historyRows(sql, 'T4_BAG');
    for (const scale of [1, 6, 24] as const) {
      const expected = expectedBagHistory(scale);
      expect(expected.length).toBeGreaterThan(0);
      expect(byKey(history.filter((h) => h.scale === scale))).toEqual(byKey(expected));
    }
    expect(await goldCount(sql)).toBe(goldFixture().length);
    const runs = await collectorRuns(sql);
    expect(runs.length).toBe(1);
    expect(runs[0].snapshots).toBe(await priceRowCount(sql, 'price_snapshots'));
    expect(runs[0].history).toBe(await priceRowCount(sql, 'price_history'));
  }, 60_000);

  test('when the fake requests are read, then prices asks for the 8 locations and qualities 1-5, history for time-scale 1, 6 and 24, in the order prices, history, gold', async () => {
    const { run, fake } = await passWithFake();
    expect(run.code).toBe(0);
    const prices = requestsOf(fake, 'prices');
    expect(prices.length).toBe(1);
    expect(requestedIds(prices[0])).toEqual(['T4_BAG']);
    expect([...queryList(prices[0], 'locations')].sort()).toEqual(await locationIds(sql));
    expect(prices[0].query.qualities).toBe('1,2,3,4,5');
    const history = requestsOf(fake, 'history');
    expect(history.map((r) => r.query['time-scale'])).toEqual(['1', '6', '24']);
    const kinds = fake.requests.map(requestKind).filter((k, i, all) => i === 0 || all[i - 1] !== k);
    expect(kinds).toEqual(['prices', 'history', 'gold']);
  }, 60_000);

  test('when the same pass runs again, then no snapshot or history row is added and the new collector row has snapshots 0 and history 0', async () => {
    expect((await passWithFake()).run.code).toBe(0);
    const snapshots = await priceRowCount(sql, 'price_snapshots');
    const history = await priceRowCount(sql, 'price_history');
    expect(snapshots).toBeGreaterThan(0);
    const { run } = await passWithFake();
    expect(run.code).toBe(0);
    expect(await priceRowCount(sql, 'price_snapshots')).toBe(snapshots);
    expect(await priceRowCount(sql, 'price_history')).toBe(history);
    const runs = await collectorRuns(sql);
    expect(runs.length).toBe(2);
    expect(runs[1].snapshots).toBe(0);
    expect(runs[1].history).toBe(0);
  }, 90_000);

  test('when a pass runs against fixtures where one T4_BAG row (one city, one quality) has a newer sell_price_min_date, then exactly one snapshot row is added', async () => {
    expect((await passWithFake()).run.code).toBe(0);
    const before = await snapshotRows(sql, 'T4_BAG');
    const changed = pricesFixture().find((r) => r.item_id === 'T4_BAG' && r.sell_price_min_date.startsWith('2'))!;
    const newer = new Date(aodpDate(changed.sell_price_min_date) + 3_600_000).toISOString().slice(0, 19);
    const dir = copyFixtures();
    try {
      setFixturePrice(dir, 'T4_BAG', changed.city, changed.quality, 'sell_price_min_date', newer);
      const { run } = await passWithFake({ fixturesDir: dir });
      expect(run.code).toBe(0);
    } finally {
      removeFixtureCopy(dir);
    }
    const after = await snapshotRows(sql, 'T4_BAG');
    expect(after.length).toBe(before.length + 1);
    const firstFetch = before[0].fetchedAt;
    const added = after.filter((r) => r.fetchedAt !== firstFetch);
    expect(added.length).toBe(1);
    expect(added[0].locationId).toBe(changed.city);
    expect(added[0].quality).toBe(changed.quality);
    expect(added[0].sellPriceMinDate).toBe(aodpDate(newer));
  }, 90_000);

  test('when the fake also returns T4_PLANKS and T5_MAIN_SWORD rows that were not requested, then it exits 0 and no rows for those ids are stored', async () => {
    const { run, fake } = await passWithFake({ extraIds: ['T4_PLANKS', 'T5_MAIN_SWORD'] });
    expect(run.code).toBe(0);
    expect(requestsOf(fake, 'prices').flatMap(requestedIds)).toEqual(['T4_BAG']);
    for (const id of ['T4_PLANKS', 'T5_MAIN_SWORD']) {
      expect(await priceRowCount(sql, 'price_snapshots', id)).toBe(0);
      expect(await priceRowCount(sql, 'price_history', id)).toBe(0);
    }
    expect(await priceRowCount(sql, 'price_snapshots', 'T4_BAG')).toBe(expectedBagSnapshots().length);
  }, 60_000);

  test('when the fake answers 429 to every prices request (scale 60), then history and gold rows are still written and skippedBatches is 1', async () => {
    const { run, fake } = await passWithFake({ failKind: 'prices', failStatus: 429 }, { COLLECTOR_CLOCK_SCALE: '60' });
    expect(run.timedOut).toBe(false);
    expect(run.code).toBe(0);
    expect(requestsOf(fake, 'prices').length).toBeGreaterThan(0);
    expect(await priceRowCount(sql, 'price_snapshots')).toBe(0);
    expect(await priceRowCount(sql, 'price_history', 'T4_BAG')).toBe(BAG_HISTORY_TOTAL());
    expect(await goldCount(sql)).toBe(goldFixture().length);
    const runs = await collectorRuns(sql);
    expect(runs.length).toBe(1);
    expect(runs[0].skippedBatches).toBe(1);
  }, 60_000);
});

describe('given 300 watched synthetic items with 20-character ids', () => {
  const ids = Array.from({ length: 300 }, (_, i) => SYNTH + String(i).padStart(6, '0'));

  test('when one pass runs (scale 60), then every request URL is under 4,000 characters and every id is in exactly one prices request and one history request per scale', async () => {
    expect(ids.every((id) => id.length === 20)).toBe(true);
    await insertSyntheticItems(sql, ids);
    for (const id of ids) await watchInEveryCity(sql, id, 'normal');
    const { run, fake } = await passWithFake({}, { COLLECTOR_CLOCK_SCALE: '60' });
    expect(run.timedOut).toBe(false);
    expect(run.code).toBe(0);
    expect(fake.requests.length).toBeGreaterThan(0);
    for (const r of fake.requests) expect(r.url.length).toBeLessThan(4000);
    const countIds = (reqs: typeof fake.requests) => {
      const seen = new Map<string, number>();
      for (const id of reqs.flatMap(requestedIds)) seen.set(id, (seen.get(id) ?? 0) + 1);
      return seen;
    };
    const prices = countIds(requestsOf(fake, 'prices'));
    expect(ids.filter((id) => prices.get(id) !== 1).length).toBe(0);
    for (const scale of ['1', '6', '24']) {
      const history = countIds(requestsOf(fake, 'history').filter((r) => r.query['time-scale'] === scale));
      expect(ids.filter((id) => history.get(id) !== 1).length).toBe(0);
    }
  }, 90_000);
});

describe('given an empty watchlist', () => {
  test('when one pass runs, then the fake receives no prices or history request, only gold, and the collector exits 0', async () => {
    expect(await watchlistCount(sql)).toBe(0);
    const { run, fake } = await passWithFake();
    expect(run.timedOut).toBe(false);
    expect(run.code).toBe(0);
    expect(requestsOf(fake, 'prices').length).toBe(0);
    expect(requestsOf(fake, 'history').length).toBe(0);
    expect(requestsOf(fake, 'gold').length).toBeGreaterThan(0);
    expect(fake.requests.every((r) => requestKind(r) === 'gold')).toBe(true);
  }, 60_000);
});
