// #47 criteria on GET /api/prices and /api/health. run.sh starts the built app three times on one migrated test db
// holding the committed item fixture: NOCACHE_URL (PRICE_CACHE_SECONDS=0), CACHED_URL (120) and WEST_URL
// (PRICE_CACHE_SECONDS=0, DEFAULT_SERVER=west). Snapshots are seeded with SQL: that is what one collector pass
// stores; one test runs build/collector once against the fake AODP (tests never touch the network).
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { connect, type Sql } from '../support/db.ts';
import { aodpDate, pricesFixture, startFakeAodp } from '../support/aodp.ts';
import { resetPriceData, runCollector, watchInEveryCity } from '../support/collector.ts';
import { getApiHealth, recordCollectorRun } from '../support/freshness.ts';
import { makeImport } from '../support/importer.ts';
import { ROOT } from '../support/repo.ts';
import {
  CITIES,
  clearDataRuns,
  clearSnapshots,
  entryFor,
  getPrices,
  hoursAgo,
  manyItemIds,
  seedSnapshot,
} from '../support/prices.ts';

const url = process.env.DATABASE_URL ?? '';
const appUrl = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set: the app did not start (see run.sh output)`);
  return value;
};
const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const ms = (iso: string | null) => Date.parse(iso as string);

let sql: Sql;

beforeAll(async () => {
  if (!url) throw new Error('DATABASE_URL is not set: run.sh could not start the test database');
  sql = connect(url);
  expect((await makeImport(url)).code).toBe(0);
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});
beforeEach(async () => {
  await clearSnapshots(sql);
  await clearDataRuns(sql);
});

describe('given one collector pass with T4_BAG watched, when GET /api/prices?items=T4_BAG', () => {
  test('after a real collector pass against the fake AODP, the 8 entries carry the latest snapshot values', async () => {
    await resetPriceData(sql);
    await watchInEveryCity(sql, 'T4_BAG');
    const fake = startFakeAodp();
    try {
      const run = await runCollector(
        { DATABASE_URL: url, COLLECTOR_ONCE: '1', AODP_BASE_URL_EUROPE: fake.url },
        40_000,
      );
      expect(run.code).toBe(0);
    } finally {
      fake.stop();
    }
    const nullIfZero = (n: number) => (n === 0 ? null : n);
    const dateMs = (s: string) => (s.startsWith('0001-01-01') ? null : aodpDate(s));
    const bag = pricesFixture().filter((r) => r.item_id === 'T4_BAG' && r.quality === 1);
    const r = await getPrices(appUrl('NOCACHE_URL'), 'items=T4_BAG');
    expect(r.status).toBe(200);
    expect(r.entries.length).toBe(8);
    expect(r.entries.map((e) => e.locationId)).toEqual([...CITIES].sort());
    for (const e of r.entries) {
      const row = bag.find((b) => b.city === e.locationId)!;
      expect(e.itemId).toBe('T4_BAG');
      expect(e.quality).toBe(1);
      expect(e.sellPriceMin).toBe(nullIfZero(row.sell_price_min));
      expect(e.buyPriceMax).toBe(nullIfZero(row.buy_price_max));
      expect(e.sellPriceMinDate === null ? null : ms(e.sellPriceMinDate)).toBe(dateMs(row.sell_price_min_date));
      expect(e.buyPriceMaxDate === null ? null : ms(e.buyPriceMaxDate)).toBe(dateMs(row.buy_price_max_date));
      expect(e.fetchedAt).toMatch(ISO_8601);
    }
  }, 60_000);

  test('it answers 200 with 8 entries for quality 1, ordered by location id, with the latest values of each city', async () => {
    const t = Date.now();
    for (const [i, city] of CITIES.entries()) {
      // An older snapshot with other values must not show.
      await seedSnapshot(sql, { city, sell: 1, sellDate: hoursAgo(9, t), buy: 1, buyDate: hoursAgo(9, t), fetchedAt: hoursAgo(3, t) });
      await seedSnapshot(sql, {
        city,
        sell: 1000 + i,
        sellDate: hoursAgo(1, t),
        buy: 500 + i,
        buyDate: hoursAgo(2, t),
        fetchedAt: hoursAgo(1, t),
      });
    }
    const r = await getPrices(appUrl('NOCACHE_URL'), 'items=T4_BAG');
    expect(r.status).toBe(200);
    expect(r.entries.length).toBe(8);
    // Ordered by location id (plain code-point order of the ids).
    expect(r.entries.map((e) => e.locationId)).toEqual([...CITIES].sort());
    for (const e of r.entries) {
      const i = CITIES.indexOf(e.locationId);
      expect(e.itemId).toBe('T4_BAG');
      expect(e.quality).toBe(1);
      expect(e.sellPriceMin).toBe(1000 + i);
      expect(e.buyPriceMax).toBe(500 + i);
      expect(e.sellPriceMinDate).toMatch(ISO_8601);
      expect(e.buyPriceMaxDate).toMatch(ISO_8601);
      expect(e.fetchedAt).toMatch(ISO_8601);
      expect(ms(e.sellPriceMinDate)).toBe(hoursAgo(1, t).getTime());
      expect(ms(e.buyPriceMaxDate)).toBe(hoursAgo(2, t).getTime());
      expect(ms(e.fetchedAt)).toBe(hoursAgo(1, t).getTime());
      expect(e.stale).toBe(false);
    }
  });

  test('an item id with no item gives entries with null prices, after the known item, ordered by item id', async () => {
    await seedSnapshot(sql, { city: 'Martlock', sell: 10, sellDate: hoursAgo(1), buy: 5, buyDate: hoursAgo(1) });
    const r = await getPrices(appUrl('NOCACHE_URL'), 'items=T4_NOPE,T4_BAG&cities=Martlock');
    expect(r.status).toBe(200);
    expect(r.entries.map((e) => e.itemId)).toEqual(['T4_BAG', 'T4_NOPE']);
    expect(r.entries[0].sellPriceMin).toBe(10);
    expect(r.entries[1]).toMatchObject({
      locationId: 'Martlock',
      sellPriceMin: null,
      sellPriceMinDate: null,
      buyPriceMax: null,
      buyPriceMaxDate: null,
      fetchedAt: null,
      stale: true,
    });
  });
});

describe('given two snapshots of T4_BAG/Martlock/quality 1/europe with different fetched_at', () => {
  test('the Martlock entry has the newer snapshot values', async () => {
    const t = Date.now();
    await seedSnapshot(sql, { city: 'Martlock', sell: 111, sellDate: hoursAgo(5, t), buy: 11, buyDate: hoursAgo(5, t), fetchedAt: hoursAgo(4, t) });
    await seedSnapshot(sql, { city: 'Martlock', sell: 222, sellDate: hoursAgo(1, t), buy: 22, buyDate: hoursAgo(1, t), fetchedAt: hoursAgo(1, t) });
    const r = await getPrices(appUrl('NOCACHE_URL'), 'items=T4_BAG&cities=Martlock');
    expect(r.status).toBe(200);
    const e = entryFor(r, 'Martlock')!;
    expect(e.sellPriceMin).toBe(222);
    expect(e.buyPriceMax).toBe(22);
    expect(ms(e.fetchedAt)).toBe(hoursAgo(1, t).getTime());
  });
});

describe('given STALE_AFTER_HOURS=6 (the default)', () => {
  const staleOf = async (sellH: number, buyH: number) => {
    const t = Date.now();
    await seedSnapshot(sql, { city: 'Martlock', sell: 1, sellDate: hoursAgo(sellH, t), buy: 1, buyDate: hoursAgo(buyH, t) });
    const r = await getPrices(appUrl('NOCACHE_URL'), 'items=T4_BAG&cities=Martlock');
    expect(r.status).toBe(200);
    return entryFor(r, 'Martlock')!.stale;
  };
  test('a Martlock snapshot with sell and buy dates 7 h ago is stale', async () => {
    expect(await staleOf(7, 7)).toBe(true);
  });
  test('with dates 1 h ago it is not stale', async () => {
    expect(await staleOf(1, 1)).toBe(false);
  });
  test('with the sell date 7 h ago and the buy date 1 h ago it is not stale', async () => {
    expect(await staleOf(7, 1)).toBe(false);
  });
});

describe('given no snapshot for Thetford', () => {
  test('the Thetford entry has null prices, dates and fetchedAt, and stale true', async () => {
    await seedSnapshot(sql, { city: 'Martlock', sell: 1, sellDate: hoursAgo(1), buy: 1, buyDate: hoursAgo(1) });
    const r = await getPrices(appUrl('NOCACHE_URL'), 'items=T4_BAG');
    expect(r.status).toBe(200);
    const e = entryFor(r, 'Thetford')!;
    expect(e).toBeDefined();
    expect(e.sellPriceMin).toBeNull();
    expect(e.sellPriceMinDate).toBeNull();
    expect(e.buyPriceMax).toBeNull();
    expect(e.buyPriceMaxDate).toBeNull();
    expect(e.fetchedAt).toBeNull();
    expect(e.stale).toBe(true);
  });
});

describe('given ?items=T4_BAG&cities=Martlock,Caerleon&quality=3', () => {
  test('it answers 2 entries, Caerleon then Martlock, with the quality 3 values', async () => {
    const t = Date.now();
    for (const [city, v] of [['Martlock', 30], ['Caerleon', 40]] as const) {
      await seedSnapshot(sql, { city, quality: 1, sell: 1, sellDate: hoursAgo(1, t), buy: 1, buyDate: hoursAgo(1, t) });
      await seedSnapshot(sql, { city, quality: 3, sell: v, sellDate: hoursAgo(1, t), buy: v - 1, buyDate: hoursAgo(1, t) });
    }
    const r = await getPrices(appUrl('NOCACHE_URL'), 'items=T4_BAG&cities=Martlock,Caerleon&quality=3');
    expect(r.status).toBe(200);
    expect(r.entries.map((e) => e.locationId)).toEqual(['Caerleon', 'Martlock']);
    expect(r.entries.map((e) => e.quality)).toEqual([3, 3]);
    expect(r.entries.map((e) => e.sellPriceMin)).toEqual([40, 30]);
    expect(r.entries.map((e) => e.buyPriceMax)).toEqual([39, 29]);
  });
});

describe('given invalid parameters', () => {
  const invalid: [string, string][] = [
    ['items missing', 'cities=Martlock'],
    ['101 ids', `items=${manyItemIds(101)}&cities=Martlock`],
    ['cities=Atlantis', 'items=T4_BAG&cities=Atlantis'],
    ['quality=0', 'items=T4_BAG&quality=0'],
    ['quality=6', 'items=T4_BAG&quality=6'],
    ['server=mars', 'items=T4_BAG&server=mars'],
  ];
  for (const [name, query] of invalid) {
    test(`${name} answers 400 invalid_query`, async () => {
      const r = await getPrices(appUrl('NOCACHE_URL'), query);
      expect(r.status).toBe(400);
      expect(r.body?.code).toBe('invalid_query');
      expect(typeof r.body?.message).toBe('string');
    });
  }
  test('exactly 100 ids answers 200', async () => {
    const r = await getPrices(appUrl('NOCACHE_URL'), `items=${manyItemIds(100)}&cities=Martlock`);
    expect(r.status).toBe(200);
    expect(r.entries.length).toBe(100);
  });
});

describe('given west and europe snapshots of T4_BAG/Martlock', () => {
  beforeEach(async () => {
    const t = Date.now();
    for (const [server, v] of [['europe', 100], ['west', 200], ['east', 300]] as const) {
      await seedSnapshot(sql, { city: 'Martlock', server, sell: v, sellDate: hoursAgo(1, t), buy: v - 1, buyDate: hoursAgo(1, t) });
    }
  });
  const q = 'items=T4_BAG&cities=Martlock';
  test('a request with the cookie server=west gets the west values', async () => {
    const r = await getPrices(appUrl('NOCACHE_URL'), q, 'server=west');
    expect(r.status).toBe(200);
    expect(r.entries[0].sellPriceMin).toBe(200);
  });
  test('?server=east with that cookie gets the east values', async () => {
    const r = await getPrices(appUrl('NOCACHE_URL'), `${q}&server=east`, 'server=west');
    expect(r.status).toBe(200);
    expect(r.entries[0].sellPriceMin).toBe(300);
  });
  test('with no cookie and DEFAULT_SERVER=west it gets the west values', async () => {
    const r = await getPrices(appUrl('WEST_URL'), q);
    expect(r.status).toBe(200);
    expect(r.entries[0].sellPriceMin).toBe(200);
  });
});

describe('given the price cache', () => {
  const q = 'items=T4_BAG&cities=Lymhurst&quality=2';
  const seedFirstThenNewer = async (base: string) => {
    const t = Date.now();
    await seedSnapshot(sql, { city: 'Lymhurst', quality: 2, sell: 100, sellDate: hoursAgo(2, t), buy: 90, buyDate: hoursAgo(2, t), fetchedAt: hoursAgo(2, t) });
    const first = await getPrices(base, q);
    await seedSnapshot(sql, { city: 'Lymhurst', quality: 2, sell: 150, sellDate: hoursAgo(1, t), buy: 140, buyDate: hoursAgo(1, t), fetchedAt: hoursAgo(1, t) });
    const second = await getPrices(base, q);
    return { first, second };
  };
  test('with PRICE_CACHE_SECONDS=120 a newer snapshot is not served by the second identical call', async () => {
    const { first, second } = await seedFirstThenNewer(appUrl('CACHED_URL'));
    expect(first.status).toBe(200);
    expect(first.entries[0].sellPriceMin).toBe(100);
    expect(second.body).toEqual(first.body);
  });
  test('with PRICE_CACHE_SECONDS=0 the second call has the new values', async () => {
    const { first, second } = await seedFirstThenNewer(appUrl('NOCACHE_URL'));
    expect(first.entries[0].sellPriceMin).toBe(100);
    expect(second.entries[0].sellPriceMin).toBe(150);
    expect(second.entries[0].buyPriceMax).toBe(140);
  });
});

describe('given a collector data_runs row, when GET /api/health', () => {
  test('lastCollectorPassAt equals its finished_at in ISO 8601', async () => {
    const finished = new Date('2026-11-20T08:15:30.000Z');
    await recordCollectorRun(sql, finished);
    const res = await getApiHealth(appUrl('NOCACHE_URL'));
    expect(res.status).toBe(200);
    expect(res.body?.lastCollectorPassAt).toMatch(ISO_8601);
    expect(Date.parse(res.body?.lastCollectorPassAt)).toBe(finished.getTime());
  });
  test('with no collector row lastCollectorPassAt is null', async () => {
    const res = await getApiHealth(appUrl('NOCACHE_URL'));
    expect(res.status).toBe(200);
    expect(res.body?.lastCollectorPassAt).toBeNull();
  });
  test('the latest collector row wins', async () => {
    await recordCollectorRun(sql, new Date('2026-11-19T00:00:00.000Z'));
    await recordCollectorRun(sql, new Date('2026-11-20T00:00:00.000Z'));
    const res = await getApiHealth(appUrl('NOCACHE_URL'));
    expect(Date.parse(res.body?.lastCollectorPassAt)).toBe(Date.parse('2026-11-20T00:00:00.000Z'));
  });
});

describe('given the change, the freshness story', () => {
  // Skipped: reran the whole suite on every commit; CI's `test` job runs make test and every run.sh on its own.
  test.skip('bash tests/acceptance/us-12/run.sh exits 0', () => {
    const r = spawnSync('bash', ['tests/acceptance/us-12/run.sh'], {
      cwd: ROOT,
      encoding: 'utf8',
      env: { ...process.env, FORGE_PREBUILT: '1' },
      timeout: 240_000,
    });
    if (r.status !== 0) console.error((r.stdout ?? '') + (r.stderr ?? ''));
    expect(r.status).toBe(0);
  }, 250_000);
});
