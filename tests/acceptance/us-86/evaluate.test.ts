// #86: POST /api/craft/evaluate on the built app (CRAFT_URL: PRICE_CACHE_SECONDS=0, STALE_AFTER_HOURS=6) with a
// migrated database imported from tests/fixtures/dumps (CRAFT_DB_URL). Every test starts from "the API setup".
// This file sends fewer than 30 evaluate requests: all of them count toward the app's 30-per-minute limit.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  clearMarket,
  constantValue,
  evaluateCraftOverHttp,
  latestConstantDate,
  treeChild,
  treeItemIds,
} from '../support/craft-api.ts';
import { connect, type Sql } from '../support/db.ts';
import { seedHistory } from '../support/history.ts';
import { makeImport } from '../support/importer.ts';
import { CITIES, hoursAgo, seedSnapshot } from '../support/prices.ts';
import { findWatched, getWatchlist, seedWatchedIn, watchlistRows } from '../support/watchlist.ts';

const url = process.env.CRAFT_DB_URL ?? '';
const app = () => {
  const v = process.env.CRAFT_URL;
  if (!v) throw new Error('CRAFT_URL is not set: the app did not start (see run.sh output)');
  return v;
};
let sql: Sql;

const BAG = { itemId: 'T4_BAG', batches: 1, craftCity: 'Martlock', server: 'europe' };
const evaluate = (body: unknown) => evaluateCraftOverHttp(app(), body);

/** A date `h` hours ago, rounded down to the second. */
const ago = (h: number) => new Date(Math.floor(hoursAgo(h).getTime() / 1000) * 1000);

/** The API setup's Martlock snapshots (europe, quality 1), all dated 1 h ago unless overridden. */
async function apiSetup(opts: { clothDate?: Date; withLeather?: boolean } = {}) {
  const fresh = ago(1);
  const cloth = opts.clothDate ?? fresh;
  await seedSnapshot(sql, { itemId: 'T4_CLOTH', city: 'Martlock', sell: 100, sellDate: cloth, fetchedAt: cloth });
  if (opts.withLeather !== false) {
    await seedSnapshot(sql, { itemId: 'T4_LEATHER', city: 'Martlock', sell: 200, sellDate: fresh, fetchedAt: fresh });
  }
  await seedSnapshot(sql, {
    itemId: 'T4_BAG',
    city: 'Martlock',
    buy: 3000,
    buyDate: fresh,
    sell: 3200,
    sellDate: fresh,
    fetchedAt: fresh,
  });
}

beforeAll(async () => {
  if (!url) throw new Error('CRAFT_DB_URL is not set: run.sh could not start the test database');
  sql = connect(url);
  const imp = await makeImport(url);
  if (imp.code !== 0) console.error(imp.stdout, imp.stderr);
  expect(imp.code).toBe(0);
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});
beforeEach(async () => {
  await clearMarket(sql);
});

describe('given the API setup, evaluating T4_BAG in Martlock on europe', () => {
  test('answers 200 with itemId T4_BAG, bought T4_CLOTH/T4_LEATHER (8 each, 100 and 200), constantsVersion and revenue', async () => {
    await apiSetup();
    const r = await evaluate(BAG);
    expect(r.status).toBe(200);
    expect(r.body.itemId).toBe('T4_BAG');

    const children = (r.body.tree.children as { itemId: string }[]).map((c) => c.itemId).sort();
    expect(children).toEqual(['T4_CLOTH', 'T4_LEATHER']);
    const cloth = treeChild(r.body, 'T4_CLOTH')!;
    const leather = treeChild(r.body, 'T4_LEATHER')!;
    expect(cloth.mode).toBe('buy');
    expect(leather.mode).toBe('buy');
    expect(cloth.quantity).toBe(8);
    expect(leather.quantity).toBe(8);
    expect(cloth.price?.value).toBe(100);
    expect(leather.price?.value).toBe(200);

    expect(r.body.constantsVersion).toBe((await latestConstantDate(sql))!);

    const tax = await constantValue(sql, 'market_tax_standard');
    expect(r.body.perBatch.revenue).toBe(Math.round(3000 * (1 - tax) * 100) / 100);
  });

  test('the response is not cached (cache-control: no-store)', async () => {
    await apiSetup();
    const r = await evaluate(BAG);
    expect(r.status).toBe(200);
    expect(r.cacheControl ?? '').toContain('no-store');
  });

  test('the same request sent twice gives byte-identical bodies', async () => {
    await apiSetup();
    const a = await evaluate(BAG);
    const b = await evaluate(BAG);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(b.text).toBe(a.text);
  });
});

test('given the T4_CLOTH Martlock snapshot dated 8 h ago, warnings has stale_price with that date and stale is true', async () => {
  const eightHoursAgo = ago(8);
  await apiSetup({ clothDate: eightHoursAgo });
  const r = await evaluate(BAG);
  expect(r.status).toBe(200);
  expect(r.body.warnings).toContainEqual({
    code: 'stale_price',
    itemId: 'T4_CLOTH',
    city: 'Martlock',
    date: eightHoursAgo.toISOString(),
  });
  expect(r.body.stale).toBe(true);
});

test('given a price_history row (scale 24, T4_LEATHER, Martlock, 2 h ago, item_count 3), warnings has low_volume count 3', async () => {
  await apiSetup();
  await seedHistory(sql, { itemId: 'T4_LEATHER', city: 'Martlock', scale: 24, ts: ago(2), avg: 200, count: 3 });
  const r = await evaluate(BAG);
  expect(r.status).toBe(200);
  expect(r.body.warnings).toContainEqual({ code: 'low_volume', itemId: 'T4_LEATHER', city: 'Martlock', count: 3 });
});

test('given no T4_LEATHER price, the status is 200, warnings has missing_price for T4_LEATHER in Martlock, profit is null', async () => {
  await apiSetup({ withLeather: false });
  const r = await evaluate(BAG);
  expect(r.status).toBe(200);
  expect(
    (r.body.warnings as any[]).some((w) => w.code === 'missing_price' && w.itemId === 'T4_LEATHER' && w.city === 'Martlock'),
  ).toBe(true);
  expect(r.body.perBatch.profit).toBeNull();
});

describe('choices', () => {
  test('with "choices":{"T4_LEATHER":"craft"} the T4_LEATHER node is crafted from its recipe (T4_HIDE, T3_LEATHER)', async () => {
    await apiSetup();
    const r = await evaluate({ ...BAG, choices: { T4_LEATHER: 'craft' } });
    expect(r.status).toBe(200);
    const leather = treeChild(r.body, 'T4_LEATHER')!;
    expect(leather.mode).toBe('craft');
    expect(leather.children.map((c) => c.itemId).sort()).toEqual(['T3_LEATHER', 'T4_HIDE']);
  });

  test('without the choice, T4_LEATHER is bought at 200', async () => {
    await apiSetup();
    const r = await evaluate(BAG);
    expect(r.status).toBe(200);
    const leather = treeChild(r.body, 'T4_LEATHER')!;
    expect(leather.mode).toBe('buy');
    expect(leather.price?.value).toBe(200);
  });
});

describe('recipe_not_found', () => {
  for (const itemId of ['NOPE', 'T4_HIDE']) {
    test(`{"itemId":"${itemId}","batches":1,"craftCity":"Martlock"} answers 404 recipe_not_found`, async () => {
      await apiSetup();
      const r = await evaluate({ itemId, batches: 1, craftCity: 'Martlock' });
      expect(r.status).toBe(404);
      expect(r.body.code).toBe('recipe_not_found');
      expect(typeof r.body.message).toBe('string');
      expect(r.body.message.length).toBeGreaterThan(0);
    });
  }
});

describe('invalid_body', () => {
  const cases: [string, unknown][] = [
    ['batches: 0', { ...BAG, batches: 0 }],
    ['batches: 10001', { ...BAG, batches: 10001 }],
    ['craftCity: "Black Market"', { ...BAG, craftCity: 'Black Market' }],
    ['buyStrategy: "later"', { ...BAG, buyStrategy: 'later' }],
    ['invalid JSON', '{"itemId":"T4_BAG","batches":1,'],
  ];
  for (const [name, body] of cases) {
    test(`${name} answers 400 invalid_body`, async () => {
      const r = await evaluate(body);
      expect(r.status).toBe(400);
      expect(r.body.code).toBe('invalid_body');
      expect(typeof r.body.message).toBe('string');
      expect(r.body.message.length).toBeGreaterThan(0);
    });
  }

  test('batches: 10000 (the upper bound) is accepted', async () => {
    await apiSetup();
    const r = await evaluate({ ...BAG, batches: 10000 });
    expect(r.status).toBe(200);
  });
});

test('with sellCity "Black Market" and a T4_BAG Black Market buy_price_max 4,000, the root price.city is Black Market', async () => {
  await apiSetup();
  const fresh = ago(1);
  await seedSnapshot(sql, { itemId: 'T4_BAG', city: 'Black Market', buy: 4000, buyDate: fresh, fetchedAt: fresh });
  const r = await evaluate({ ...BAG, sellCity: 'Black Market' });
  expect(r.status).toBe(200);
  expect(r.body.tree.price.city).toBe('Black Market');
});

describe('watchlist', () => {
  test('given an empty watchlist, a successful evaluate adds every tree id x 8 locations as normal; GET /api/watchlist lists them', async () => {
    await apiSetup();
    const r = await evaluate(BAG);
    expect(r.status).toBe(200);
    const ids = treeItemIds(r.body);
    expect(ids).toEqual(expect.arrayContaining(['T4_BAG', 'T4_CLOTH', 'T4_LEATHER']));
    const listed = await getWatchlist(app());
    expect(listed.status).toBe(200);
    for (const id of ids) {
      const rows = await watchlistRows(sql, id);
      expect(rows.map((x) => x.locationId).sort()).toEqual([...CITIES].sort());
      expect(rows.every((x) => x.priority === 'normal')).toBe(true);
      const item = findWatched(listed, id);
      expect(item).toBeDefined();
      expect([...item!.locations].sort()).toEqual([...CITIES].sort());
      expect(item!.priority).toBe('normal');
    }
  });

  test('given T4_BAG in Martlock with priority high, a successful evaluate leaves that row high', async () => {
    await apiSetup();
    await seedWatchedIn(sql, 'T4_BAG', 'Martlock', 'high');
    const r = await evaluate(BAG);
    expect(r.status).toBe(200);
    const martlock = (await watchlistRows(sql, 'T4_BAG')).find((x) => x.locationId === 'Martlock');
    expect(martlock?.priority).toBe('high');
  });
});
