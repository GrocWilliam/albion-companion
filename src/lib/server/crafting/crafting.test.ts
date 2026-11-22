import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { startTestDb, type TestDb } from '../../../../scripts/test-db';
import { LOCATIONS } from '../../../../importer/locations';
import { CONSTANT_KEYS } from '../../calc/craft';
import { createDb, type Db } from '../db';
import { gameConstants, items, locations, priceHistory, priceSnapshots, recipes, watchlist } from '../db/schema';
import { watchMissing } from '../market/watchlist';
import { getGameConstants } from './constants';
import { itemValueOf, loadCraftData } from './data';
import { evaluateCraftRequest } from './evaluate';
import { craftBodySchema } from './query';

let testDb: TestDb;
let db: Db;
const NOW = new Date('2026-06-10T12:00:00.000Z');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600_000);

const item = (itemId: string, category = 'resources', stats: Record<string, unknown> = {}) => ({
  itemId,
  tier: 4,
  enchantment: 0,
  category,
  subcategory: category,
  names: { en: itemId, fr: null },
  searchNames: { en: itemId, fr: itemId },
  stats,
});

async function seedConstants(effectiveFrom = '2026-01-01') {
  await db
    .insert(gameConstants)
    .values(CONSTANT_KEYS.map((key) => ({ key, value: key === 'low_volume_threshold' ? '5' : '0.1', effectiveFrom })));
}

beforeAll(async () => {
  testDb = await startTestDb();
  db = createDb(testDb.url);
  await db.insert(locations).values(LOCATIONS).onConflictDoNothing();
  await db
    .insert(items)
    .values([
      item('T4_BAG', 'accessories', { itemvalue: '64' }),
      item('T4_CLOTH'),
      item('T4_LEATHER', 'resources', { itemvalue: 'x' }),
      item('T4_HIDE'),
      item('LOOP_A'),
      item('LOOP_B'),
    ]);
  const r = (itemId: string, res: [string, number][], variant = 0) => ({
    itemId,
    variant,
    resources: res.map(([item_id, count]) => ({ item_id, count })),
    outputCount: 1,
  });
  await db.insert(recipes).values([
    r('T4_BAG', [
      ['T4_CLOTH', 8],
      ['T4_LEATHER', 8],
    ]),
    r('T4_BAG', [['T4_HIDE', 1]], 1),
    r('T4_LEATHER', [['T4_HIDE', 2]]),
    r('LOOP_A', [['LOOP_B', 1]]),
    r('LOOP_B', [['LOOP_A', 1]]),
  ]);
}, 60_000);
afterAll(async () => {
  await db?.$client.end({ timeout: 5 });
  await testDb?.stop();
});
beforeEach(async () => {
  await db.delete(gameConstants);
  await db.delete(watchlist);
  await db.delete(priceSnapshots);
  await db.delete(priceHistory);
});

test('getGameConstants: latest row on or before the date', async () => {
  await db.insert(gameConstants).values([
    { key: 'rrr_base', value: '0.15', effectiveFrom: '2026-01-01' },
    { key: 'rrr_base', value: '0.2', effectiveFrom: '2026-07-01' },
    { key: 'later_only', value: '1', effectiveFrom: '2026-07-01' },
  ]);
  const r = await getGameConstants(db, '2026-06-01');
  expect(r.constants).toEqual({ rrr_base: { value: 0.15, effectiveFrom: '2026-01-01' } });
  expect((await getGameConstants(db, '2026-07-01')).constants.rrr_base).toEqual({
    value: 0.2,
    effectiveFrom: '2026-07-01',
  });
});

test('getGameConstants: city bonuses of the newest city_bonus date only', async () => {
  await db.insert(gameConstants).values([
    { key: 'city_bonus:Martlock:bags', value: '1', effectiveFrom: '2026-01-01' },
    { key: 'city_bonus:Lymhurst:bags', value: '1', effectiveFrom: '2026-03-01' },
    { key: 'city_bonus:Lymhurst:bow', value: '1', effectiveFrom: '2026-03-01' },
    { key: 'city_bonus:Thetford:bags', value: '1', effectiveFrom: '2026-09-01' },
  ]);
  const r = await getGameConstants(db, '2026-06-01');
  expect(r.cityBonuses).toEqual(['city_bonus:Lymhurst:bags', 'city_bonus:Lymhurst:bow']);
  expect(r.constants).toEqual({});
  expect((await getGameConstants(db, '2025-01-01')).cityBonuses).toEqual([]);
});

test('itemValueOf', () => {
  expect(itemValueOf({ itemvalue: '64' })).toBe(64);
  expect(itemValueOf({ itemvalue: 12 })).toBe(12);
  expect(itemValueOf({ itemvalue: 'x' })).toBeNull();
  expect(itemValueOf({})).toBeNull();
  expect(itemValueOf(null)).toBeNull();
});

test('loadCraftData: null without a recipe, else tree, items, prices in LOCATIONS order and 48 h counts', async () => {
  await seedConstants();
  expect(await loadCraftData(db, { itemId: 'T4_HIDE', server: 'east', now: NOW, staleAfterHours: 6 })).toBeNull();
  expect(await loadCraftData(db, { itemId: 'NOPE', server: 'east', now: NOW, staleAfterHours: 6 })).toBeNull();
  await db.insert(priceSnapshots).values({
    itemId: 'T4_CLOTH',
    locationId: 'Martlock',
    quality: 1,
    server: 'west',
    sellPriceMin: 100,
    sellPriceMinDate: hoursAgo(1),
    fetchedAt: hoursAgo(1),
  });
  const h = (ts: Date, itemCount: number, extra: Partial<typeof priceHistory.$inferInsert> = {}) => ({
    itemId: 'T4_LEATHER',
    locationId: 'Martlock',
    quality: 1,
    server: 'west',
    scale: 24,
    ts,
    itemCount,
    ...extra,
  });
  await db
    .insert(priceHistory)
    .values([
      h(hoursAgo(30), 9),
      h(hoursAgo(2), 3),
      h(hoursAgo(1), 50, { scale: 6 }),
      h(hoursAgo(1), 60, { server: 'east' }),
      h(hoursAgo(50), 70, { locationId: 'Lymhurst' }),
    ]);
  const d = (await loadCraftData(db, { itemId: 'T4_BAG', server: 'west', now: NOW, staleAfterHours: 6 }))!;
  expect(Object.keys(d.recipes).sort()).toEqual(['T4_BAG', 'T4_LEATHER']);
  expect(d.recipes.T4_BAG.resources.map((r) => r.itemId)).toEqual(['T4_CLOTH', 'T4_LEATHER']);
  expect(Object.keys(d.prices).sort()).toEqual(['T4_BAG', 'T4_CLOTH', 'T4_HIDE', 'T4_LEATHER']);
  expect(Object.keys(d.prices.T4_CLOTH)).toEqual(LOCATIONS.map((l) => l.locationId));
  expect(d.prices.T4_CLOTH.Martlock).toEqual({
    sellPriceMin: 100,
    sellPriceMinDate: hoursAgo(1).toISOString(),
    buyPriceMax: null,
    buyPriceMaxDate: null,
    count24h: 0,
  });
  expect(d.prices.T4_LEATHER.Martlock.count24h).toBe(3);
  expect(d.prices.T4_LEATHER.Lymhurst.count24h).toBe(0);
  expect(d.items.T4_BAG).toEqual({ category: 'accessories', subcategory: 'accessories', itemValue: 64 });
  expect(d.items.T4_LEATHER.itemValue).toBeNull();
  expect(d.constants.rrr_base).toEqual({ value: 0.1, effectiveFrom: '2026-01-01' });
  expect(d.staleAfterHours).toBe(6);
});

const BAG = craftBodySchema.parse({ itemId: 'T4_BAG', batches: 1, craftCity: 'Martlock' });
const BAG_INPUT = (({ server, ...rest }) => {
  expect(server).toBeUndefined();
  return rest;
})(BAG);

test('evaluateCraftRequest: maps errors and watches the tree on success without changing priorities', async () => {
  expect(await evaluateCraftRequest(db, { ...BAG_INPUT, itemId: 'T4_HIDE' }, 'europe', NOW, 6)).toEqual({
    ok: false,
    code: 'recipe_not_found',
  });
  expect(await evaluateCraftRequest(db, BAG_INPUT, 'europe', NOW, 6)).toEqual({ ok: false, code: 'constants_missing' });
  expect(await db.select().from(watchlist)).toEqual([]);

  await seedConstants();
  expect(
    await evaluateCraftRequest(db, { ...BAG_INPUT, itemId: 'LOOP_A', choices: { LOOP_B: 'craft' } }, 'europe', NOW, 6),
  ).toEqual({
    ok: false,
    code: 'recipe_cycle',
  });

  await db.insert(watchlist).values({ itemId: 'T4_BAG', locationId: 'Martlock', priority: 'high' });
  const r = await evaluateCraftRequest(db, BAG_INPUT, 'europe', NOW, 6);
  expect(r.ok).toBe(true);
  if (!r.ok) return;
  expect(r.result.itemId).toBe('T4_BAG');
  expect(JSON.stringify(r.result)).not.toContain(NOW.toISOString());
  const rows = await db.select().from(watchlist);
  expect(rows.length).toBe(3 * LOCATIONS.length);
  expect(new Set(rows.map((x) => x.itemId))).toEqual(new Set(['T4_BAG', 'T4_CLOTH', 'T4_LEATHER']));
  expect(rows.find((x) => x.itemId === 'T4_BAG' && x.locationId === 'Martlock')?.priority).toBe('high');
  expect(rows.filter((x) => x.priority === 'normal').length).toBe(3 * LOCATIONS.length - 1);
});

test('watchMissing skips unknown ids and never changes an existing priority', async () => {
  await db.insert(watchlist).values({ itemId: 'T4_HIDE', locationId: 'Caerleon', priority: 'low' });
  await watchMissing(db, ['T4_HIDE', 'UNKNOWN', 'T4_HIDE']);
  await watchMissing(db, []);
  const rows = await db.select().from(watchlist);
  expect(rows.length).toBe(LOCATIONS.length);
  expect(rows.find((x) => x.locationId === 'Caerleon')?.priority).toBe('low');
});

test('craftBodySchema: defaults, bounds and cities', () => {
  expect(BAG).toEqual({
    itemId: 'T4_BAG',
    batches: 1,
    craftCity: 'Martlock',
    buyCity: 'Martlock',
    sellCity: 'Martlock',
    focus: false,
    premium: false,
    buyStrategy: 'instant',
    sellStrategy: 'instant',
    choices: {},
  });
  const ok = (b: object) =>
    craftBodySchema.safeParse({ itemId: 'T4_BAG', batches: 1, craftCity: 'Martlock', ...b }).success;
  expect(ok({ batches: 10_000, sellCity: 'Black Market', server: 'west', stationUsageFee: 0 })).toBe(true);
  expect(ok({ now: '2020-01-01' })).toBe(true);
  expect('now' in craftBodySchema.parse({ itemId: 'X', batches: 1, craftCity: 'Martlock', now: 'x' })).toBe(false);
  for (const bad of [
    { batches: 0 },
    { batches: 10_001 },
    { batches: 1.5 },
    { craftCity: 'Black Market' },
    { buyCity: 'Black Market' },
    { sellCity: 'Paris' },
    { buyStrategy: 'later' },
    { stationUsageFee: -1 },
    { choices: { T4_LEATHER: 'steal' } },
    { server: 'mars' },
    { itemId: '' },
  ]) {
    expect(ok(bad)).toBe(false);
  }
});
