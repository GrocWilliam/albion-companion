// #48 criteria on GET /api/prices/history and GET /api/gold. Rows are seeded with SQL (what a collector pass
// stores); one test runs build/collector once against the fake AODP. No network.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { goldFixture, startFakeAodp } from '../support/aodp.ts';
import { resetPriceData, runCollector } from '../support/collector.ts';
import { makeImport } from '../support/importer.ts';
import {
  clearHistoryAndGold,
  daysAgo,
  getGold,
  getHistory,
  nowSeconds,
  q,
  seedGold,
  seedHistory,
} from '../support/history.ts';

const url = process.env.DATABASE_URL ?? '';
const app = () => {
  const v = process.env.APP_URL;
  if (!v) throw new Error('APP_URL is not set: the app did not start (see run.sh output)');
  return v;
};
const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const ms = (s: string) => Date.parse(s);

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
  await clearHistoryAndGold(sql);
});

async function seedBagHistory(now: Date) {
  await seedHistory(sql, { city: 'Martlock', ts: daysAgo(2, now), avg: 102, count: 12 });
  await seedHistory(sql, { city: 'Martlock', ts: daysAgo(1, now), avg: 101, count: 11 });
  await seedHistory(sql, { city: 'Caerleon', ts: daysAgo(1, now), avg: 201, count: 21 });
  await seedHistory(sql, { city: 'Martlock', ts: daysAgo(10, now), avg: 110, count: 10 });
}

describe('given T4_BAG history rows, when GET /api/prices/history', () => {
  test('?item=T4_BAG&city=Martlock answers 200 with the 2 recent Martlock points in ts order, without locationId', async () => {
    const now = nowSeconds();
    await seedBagHistory(now);
    const r = await getHistory(app(), 'item=T4_BAG&city=Martlock');
    expect(r.status).toBe(200);
    expect(r.points.length).toBe(2);
    expect(r.points.map((p) => ms(p.ts))).toEqual([daysAgo(2, now).getTime(), daysAgo(1, now).getTime()]);
    expect(r.points.map((p) => p.avgPrice)).toEqual([102, 101]);
    expect(r.points.map((p) => p.itemCount)).toEqual([12, 11]);
    for (const p of r.points) {
      expect(p.ts).toMatch(ISO_8601);
      expect('locationId' in p).toBe(false);
    }
  });

  test('?item=T4_BAG lists the 3 recent points ordered by ts then locationId, each with locationId', async () => {
    const now = nowSeconds();
    await seedBagHistory(now);
    const r = await getHistory(app(), 'item=T4_BAG');
    expect(r.status).toBe(200);
    expect(r.points.map((p) => [ms(p.ts), p.locationId])).toEqual([
      [daysAgo(2, now).getTime(), 'Martlock'],
      [daysAgo(1, now).getTime(), 'Caerleon'],
      [daysAgo(1, now).getTime(), 'Martlock'],
    ]);
    expect(r.points.map((p) => p.avgPrice)).toEqual([102, 201, 101]);
  });

  test('scale=1 returns only scale 1 points; with no scale only scale 6 points', async () => {
    const now = nowSeconds();
    await seedHistory(sql, { city: 'Martlock', ts: daysAgo(1, now), avg: 1, scale: 1 });
    await seedHistory(sql, { city: 'Martlock', ts: daysAgo(2, now), avg: 6, scale: 6 });
    await seedHistory(sql, { city: 'Martlock', ts: daysAgo(3, now), avg: 24, scale: 24 });
    const one = await getHistory(app(), 'item=T4_BAG&city=Martlock&scale=1');
    expect(one.status).toBe(200);
    expect(one.points.map((p) => p.avgPrice)).toEqual([1]);
    const dflt = await getHistory(app(), 'item=T4_BAG&city=Martlock');
    expect(dflt.points.map((p) => p.avgPrice)).toEqual([6]);
    const day = await getHistory(app(), 'item=T4_BAG&city=Martlock&scale=24');
    expect(day.points.map((p) => p.avgPrice)).toEqual([24]);
  });

  test('quality defaults to 1 and can be chosen', async () => {
    const now = nowSeconds();
    await seedHistory(sql, { city: 'Martlock', ts: daysAgo(1, now), avg: 11, quality: 1 });
    await seedHistory(sql, { city: 'Martlock', ts: daysAgo(1, now), avg: 33, quality: 3 });
    expect((await getHistory(app(), 'item=T4_BAG&city=Martlock')).points.map((p) => p.avgPrice)).toEqual([11]);
    expect((await getHistory(app(), 'item=T4_BAG&city=Martlock&quality=3')).points.map((p) => p.avgPrice)).toEqual([33]);
  });

  test('from=<now-15d>&to=<now> includes the now-10d row; the default range (7 days) does not', async () => {
    const now = nowSeconds();
    await seedBagHistory(now);
    const wide = await getHistory(app(), `item=T4_BAG&city=Martlock&from=${q(daysAgo(15, now))}&to=${q(now)}`);
    expect(wide.status).toBe(200);
    expect(wide.points.length).toBe(3);
    expect(ms(wide.points[0].ts)).toBe(daysAgo(10, now).getTime());
    const dflt = await getHistory(app(), 'item=T4_BAG&city=Martlock');
    expect(dflt.points.length).toBe(2);
  });

  test('from and to are inclusive', async () => {
    const now = nowSeconds();
    await seedBagHistory(now);
    const r = await getHistory(
      app(),
      `item=T4_BAG&city=Martlock&from=${q(daysAgo(2, now))}&to=${q(daysAgo(1, now))}`,
    );
    expect(r.status).toBe(200);
    expect(r.points.map((p) => p.avgPrice)).toEqual([102, 101]);
  });

  test('a span of exactly 366 days is accepted', async () => {
    const r = await getHistory(app(), 'item=T4_BAG&from=2025-10-31&to=2026-11-01');
    expect(r.status).toBe(200);
    expect(r.points).toEqual([]);
  });

  const invalid: [string, string][] = [
    ['item missing', 'city=Martlock'],
    ['scale=2', 'item=T4_BAG&scale=2'],
    ['quality=7', 'item=T4_BAG&quality=7'],
    ['from after to', 'item=T4_BAG&from=2026-11-10&to=2026-11-01'],
    ['from equal to', 'item=T4_BAG&from=2026-11-01&to=2026-11-01'],
    ['a span over 366 days', 'item=T4_BAG&from=2025-01-01&to=2026-11-01'],
    ['from=yesterday', 'item=T4_BAG&from=yesterday'],
    ['server=mars', 'item=T4_BAG&server=mars'],
  ];
  for (const [name, query] of invalid) {
    test(`${name} answers 400 invalid_query`, async () => {
      const r = await getHistory(app(), query);
      expect(r.status).toBe(400);
      expect(r.body.code).toBe('invalid_query');
      expect(typeof r.body.message).toBe('string');
    });
  }

  test('an item id with no history, or no item, gives 200 {"points":[]}', async () => {
    const now = nowSeconds();
    await seedBagHistory(now);
    for (const id of ['T5_MAIN_SWORD', 'T4_NOPE']) {
      const r = await getHistory(app(), `item=${id}`);
      expect(r.status).toBe(200);
      expect(r.body).toEqual({ points: [] });
    }
  });

  test('west rows and the cookie server=west give west points only; europe is the default', async () => {
    const now = nowSeconds();
    await seedHistory(sql, { city: 'Martlock', ts: daysAgo(1, now), avg: 5, server: 'west' });
    await seedHistory(sql, { city: 'Martlock', ts: daysAgo(2, now), avg: 7, server: 'europe' });
    const west = await getHistory(app(), 'item=T4_BAG', 'server=west');
    expect(west.status).toBe(200);
    expect(west.points.map((p) => p.avgPrice)).toEqual([5]);
    const dflt = await getHistory(app(), 'item=T4_BAG');
    expect(dflt.points.map((p) => p.avgPrice)).toEqual([7]);
    const param = await getHistory(app(), 'item=T4_BAG&server=west');
    expect(param.points.map((p) => p.avgPrice)).toEqual([5]);
  });
});

describe('given gold rows, when GET /api/gold', () => {
  async function seedEurope(now: Date) {
    await seedGold(sql, daysAgo(2, now), 4002);
    await seedGold(sql, daysAgo(1, now), 4001);
    await seedGold(sql, daysAgo(10, now), 4010);
  }

  test('it answers 200 with the 2 recent points in ts order as {ts, price}', async () => {
    const now = nowSeconds();
    await seedEurope(now);
    const r = await getGold(app());
    expect(r.status).toBe(200);
    expect(r.points.length).toBe(2);
    expect(r.points.map((p) => ms(p.ts))).toEqual([daysAgo(2, now).getTime(), daysAgo(1, now).getTime()]);
    expect(r.points.map((p) => p.price)).toEqual([4002, 4001]);
    for (const p of r.points) expect(p.ts).toMatch(ISO_8601);
  });

  test('with server=west, only west rows', async () => {
    const now = nowSeconds();
    await seedEurope(now);
    await seedGold(sql, daysAgo(1, now), 3001, 'west');
    const r = await getGold(app(), 'server=west');
    expect(r.status).toBe(200);
    expect(r.points.map((p) => p.price)).toEqual([3001]);
    const cookie = await getGold(app(), '', 'server=west');
    expect(cookie.points.map((p) => p.price)).toEqual([3001]);
  });

  test('with from=<now-15d>, 3 points', async () => {
    const now = nowSeconds();
    await seedEurope(now);
    const r = await getGold(app(), `from=${q(daysAgo(15, now))}`);
    expect(r.status).toBe(200);
    expect(r.points.map((p) => p.price)).toEqual([4010, 4002, 4001]);
  });

  for (const [name, query] of [
    ['from after to', 'from=2026-11-10&to=2026-11-01'],
    ['a span over 366 days', 'from=2025-01-01&to=2026-11-01'],
    ['from=yesterday', 'from=yesterday'],
    ['server=mars', 'server=mars'],
  ] as const) {
    test(`${name} answers 400 invalid_query`, async () => {
      const r = await getGold(app(), query);
      expect(r.status).toBe(400);
      expect(r.body.code).toBe('invalid_query');
    });
  }

  test('with no rows it answers 200 {"points":[]}', async () => {
    const r = await getGold(app());
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ points: [] });
  });

  test('after one collector pass against the fake AODP, it lists every point of gold.json', async () => {
    await resetPriceData(sql);
    const fixture = goldFixture();
    const fake = startFakeAodp();
    try {
      const run = await runCollector({ DATABASE_URL: url, COLLECTOR_ONCE: '1', AODP_BASE_URL_EUROPE: fake.url }, 40_000);
      expect(run.code).toBe(0);
    } finally {
      fake.stop();
    }
    const first = Math.min(...fixture.map((p) => p.ts));
    const last = Math.max(...fixture.map((p) => p.ts));
    const r = await getGold(app(), `from=${q(new Date(first))}&to=${q(new Date(last))}`);
    expect(r.status).toBe(200);
    expect(r.points.map((p) => [ms(p.ts), p.price])).toEqual(
      [...fixture].sort((a, b) => a.ts - b.ts).map((p) => [p.ts, p.price]),
    );
  }, 60_000);
});
