import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { startTestDb, type TestDb } from '../../../../scripts/test-db';
import { LOCATIONS } from '../../../../importer/locations';
import { CONSTANT_KEYS, evaluateCraft } from '../../calc/craft';
import { config } from '../config';
import { createDb, type Db } from '../db';
import * as schema from '../db/schema';
import { gameConstants, items, locations, priceSnapshots, recipes, watchlist } from '../db/schema';
import { loadCraftData, loadCraftDataMany } from './data';
import { rankingQuerySchema } from './query';
import { rankCrafts, sortRows, type RankingQuery, type RankingRow } from './ranking';

let testDb: TestDb;
let db: Db;
const NOW = new Date('2026-06-10T12:00:00.000Z');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600_000);
// staleAfterHours is part of the ranking cache key: a fresh value per call is a cache miss (PRICE_CACHE_SECONDS may be on).
let calls = 0;
const fresh = () => 6 + ++calls / 1e6;

const item = (itemId: string, category: string, en = itemId, fr: string | null = null) => ({
  itemId,
  tier: 4,
  enchantment: 0,
  category,
  subcategory: category === 'gear' ? 'gearsub' : category,
  names: { en, fr },
  searchNames: { en: en.toLowerCase(), fr: (fr ?? en).toLowerCase() },
  stats: { itemvalue: '16' },
});
const recipe = (itemId: string, res: [string, number][]) => ({
  itemId,
  variant: 0,
  resources: res.map(([item_id, count]) => ({ item_id, count })),
  outputCount: 1,
});

const Q: RankingQuery = {
  category: 'gear',
  craftCity: 'Martlock',
  sort: 'profit',
  focus: false,
  premium: false,
  buyStrategy: 'instant',
  sellStrategy: 'instant',
  lang: 'en',
  limit: 20,
  offset: 0,
};

beforeAll(async () => {
  testDb = await startTestDb();
  db = createDb(testDb.url);
  await db.insert(locations).values(LOCATIONS).onConflictDoNothing();
  await db
    .insert(items)
    .values([
      item('G_A', 'gear', 'Alpha', 'Alpha fr'),
      item('G_B', 'gear', 'Bravo', 'Bravo fr'),
      item('G_C', 'gear', 'Charlie'),
      item('G_D', 'gear', 'Delta'),
      item('G_LOOP', 'gear', 'Loop'),
      item('G_NORECIPE', 'gear', 'No recipe'),
      item('R_1', 'res'),
      item('R_2', 'res'),
      item('R_RAW', 'res'),
    ]);
  await db
    .insert(recipes)
    .values([
      recipe('G_A', [['R_1', 2]]),
      recipe('G_B', [['R_2', 1]]),
      recipe('G_C', [['R_2', 3]]),
      recipe('G_D', [['R_1', 1]]),
      recipe('G_LOOP', [['G_LOOP', 1]]),
      recipe('R_1', [['R_RAW', 2]]),
    ]);
}, 60_000);
afterAll(async () => {
  await db?.$client.end({ timeout: 5 });
  await testDb?.stop();
});

async function seedConstants(skip?: string) {
  await db.insert(gameConstants).values(
    CONSTANT_KEYS.filter((k) => k !== skip).map((key) => ({
      key,
      value: key === 'low_volume_threshold' ? '0' : key.startsWith('rrr') ? '0.1' : '0',
      effectiveFrom: key === 'rrr_base' ? '2026-02-01' : '2026-01-01',
    })),
  );
}
async function price(itemId: string, sell: number, buy: number, city = 'Martlock') {
  await db.insert(priceSnapshots).values({
    itemId,
    locationId: city,
    quality: 1,
    server: 'europe',
    sellPriceMin: sell,
    sellPriceMinDate: hoursAgo(1),
    buyPriceMax: buy,
    buyPriceMaxDate: hoursAgo(1),
    fetchedAt: hoursAgo(1),
  });
}

beforeEach(async () => {
  await db.delete(gameConstants);
  await db.delete(watchlist);
  await db.delete(priceSnapshots);
  await seedConstants();
  await price('R_1', 10, 9);
  await price('R_2', 10, 9);
  await price('G_A', 100, 90); // profit 90 - 18 = 72, margin 400%
  await price('G_B', 100, 30); // 30 - 9 = 21, margin ~233%
  await price('G_C', 100, 30); // 30 - 27 = 3
});

test('loadCraftDataMany: category or subcategory roots with a recipe, trees, prices in the given cities only', async () => {
  const many = await loadCraftDataMany(db, {
    category: 'gearsub',
    cities: ['Martlock'],
    server: 'europe',
    now: NOW,
    staleAfterHours: 6,
  });
  expect(many.rootIds).toEqual(['G_A', 'G_B', 'G_C', 'G_D', 'G_LOOP']);
  expect(many.direct.G_A).toEqual(['R_1']);
  expect(Object.keys(many.data.recipes).sort()).toEqual(['G_A', 'G_B', 'G_C', 'G_D', 'G_LOOP', 'R_1']);
  expect(Object.keys(many.data.prices.G_A)).toEqual(['Martlock']);
  expect(many.data.prices.G_A.Martlock.buyPriceMax).toBe(90);
  expect(many.data.items.R_RAW).toBeDefined();

  const byIds = await loadCraftDataMany(db, {
    rootIds: ['G_B', 'R_2', 'NOPE'],
    cities: ['Martlock'],
    server: 'europe',
    now: NOW,
    staleAfterHours: 6,
  });
  expect(byIds.rootIds).toEqual(['G_B']);
  const none = await loadCraftDataMany(db, {
    category: 'nope',
    cities: ['Martlock'],
    server: 'europe',
    now: NOW,
    staleAfterHours: 6,
  });
  expect(none.rootIds).toEqual([]);
  expect(none.data.constants.rrr_base.effectiveFrom).toBe('2026-02-01');
});

test('loadCraftData and loadCraftDataMany give the same evaluation', async () => {
  const input = {
    itemId: 'G_A',
    batches: 1,
    craftCity: 'Martlock',
    buyCity: 'Martlock',
    sellCity: 'Martlock',
    focus: false,
    premium: false,
    buyStrategy: 'instant' as const,
    sellStrategy: 'instant' as const,
    now: NOW.toISOString(),
  };
  const one = (await loadCraftData(db, { itemId: 'G_A', server: 'europe', now: NOW, staleAfterHours: 6 }))!;
  const many = await loadCraftDataMany(db, {
    rootIds: ['G_A'],
    cities: ['Martlock'],
    server: 'europe',
    now: NOW,
    staleAfterHours: 6,
  });
  const a = evaluateCraft(input, one);
  const b = evaluateCraft(input, many.data);
  expect(b.perBatch).toEqual(a.perBatch);
  expect(b.marginPct).toEqual(a.marginPct);
  expect(b.warnings).toEqual(a.warnings);
});

test('rankCrafts: profit and margin order, nulls last by name, cycles listed, pages and watchlist', async () => {
  const r = await rankCrafts(db, Q, 'europe', NOW, fresh());
  if (!r.ok) throw new Error('not ok');
  expect(r.total).toBe(5);
  expect(r.constantsVersion).toBe('2026-02-01');
  expect(r.items.map((i) => i.itemId)).toEqual(['G_A', 'G_B', 'G_C', 'G_D', 'G_LOOP']);
  expect(r.items[0]).toEqual({
    itemId: 'G_A',
    name: 'Alpha',
    profitPerBatch: 72,
    profitPerUnit: 72,
    margin: 400,
    stale: false,
    warnings: 0,
  });
  expect(r.items[3].profitPerBatch).toBeNull();
  expect(r.items[4]).toMatchObject({ itemId: 'G_LOOP', profitPerBatch: null, margin: null, warnings: 0 });

  const page = await rankCrafts(db, { ...Q, limit: 2, offset: 1, lang: 'fr' }, 'europe', NOW, fresh());
  if (!page.ok) throw new Error('not ok');
  expect(page.total).toBe(5);
  expect(page.items.map((i) => i.name)).toEqual(['Bravo fr', 'Charlie']);

  const watched = await db.select().from(watchlist);
  expect(new Set(watched.map((w) => w.itemId))).toEqual(new Set(['G_A', 'G_B', 'G_C', 'G_D', 'G_LOOP', 'R_1', 'R_2']));
  expect(watched.every((w) => w.priority === 'normal')).toBe(true);
  expect(watched.length).toBe(7 * LOCATIONS.length);
});

test('rankCrafts: unknown category is empty with a version; a missing constant fails', async () => {
  expect(await rankCrafts(db, { ...Q, category: 'nope' }, 'europe', NOW, fresh())).toEqual({
    ok: true,
    items: [],
    total: 0,
    constantsVersion: '2026-02-01',
  });
  await db.delete(gameConstants);
  await seedConstants('station_fee_factor');
  expect(await rankCrafts(db, Q, 'europe', NOW, fresh())).toEqual({ ok: false, code: 'constants_missing' });
  expect(await rankCrafts(db, { ...Q, category: 'nope' }, 'europe', NOW, fresh())).toEqual({
    ok: false,
    code: 'constants_missing',
  });
});

test('rankCrafts issues the same number of statements for 1 and 5 roots', async () => {
  let count = 0;
  const client = postgres(testDb.url, { max: 1, onnotice: () => {}, debug: () => void count++ });
  const counted = drizzle(client, { schema }) as unknown as Db;
  try {
    await client`select 1`;
    const counts: number[] = [];
    for (const category of ['gear', 'gearsub', 'res']) {
      count = 0;
      const r = await rankCrafts(counted, { ...Q, category }, 'europe', NOW, fresh());
      expect(r.ok).toBe(true);
      counts.push(count);
    }
    expect(counts[1]).toBe(counts[0]);
    expect(counts[2]).toBe(counts[0]);
  } finally {
    await client.end({ timeout: 5 });
  }
});

test('sortRows: ties by name then id', () => {
  const row = (itemId: string, name: string, v: number | null): RankingRow => ({
    itemId,
    name,
    profitPerBatch: v,
    profitPerUnit: v,
    margin: v === null ? null : -v,
    stale: false,
    warnings: 0,
  });
  const rows = [row('B', 'x', 5), row('A', 'x', 5), row('C', 'a', null), row('D', 'b', 9), row('E', 'a', 5)];
  expect(sortRows(rows, 'profit').map((r) => r.itemId)).toEqual(['D', 'E', 'A', 'B', 'C']);
  expect(sortRows(rows, 'margin').map((r) => r.itemId)).toEqual(['E', 'A', 'B', 'D', 'C']);
});

test('rankingQuerySchema: defaults, bounds, strict', () => {
  expect(rankingQuerySchema.parse({ category: 'bags' })).toEqual({
    category: 'bags',
    craftCity: 'Bridgewatch',
    sort: 'profit',
    focus: false,
    premium: false,
    buyStrategy: 'instant',
    sellStrategy: 'instant',
    lang: 'en',
    limit: 20,
    offset: 0,
  });
  expect(rankingQuerySchema.parse({ category: 'x', focus: 'true', premium: '1', limit: '100' })).toMatchObject({
    focus: true,
    premium: true,
    limit: 100,
  });
  for (const bad of [
    {},
    { category: '' },
    { category: 'a'.repeat(101) },
    { category: 'x', craftCity: 'Black Market' },
    { category: 'x', sort: 'price' },
    { category: 'x', focus: 'yes' },
    { category: 'x', sellStrategy: 'x' },
    { category: 'x', limit: '0' },
    { category: 'x', limit: '101' },
    { category: 'x', offset: '-1' },
    { category: 'x', lang: 'de' },
    { category: 'x', server: 'mars' },
    { category: 'x', other: '1' },
  ]) {
    expect(rankingQuerySchema.safeParse(bad).success).toBe(false);
  }
});

test.if(config.PRICE_CACHE_SECONDS > 0)('rankCrafts: the full list is cached, pages sliced from it', async () => {
  const stale = fresh();
  const first = await rankCrafts(db, Q, 'europe', NOW, stale);
  await db.delete(priceSnapshots);
  const again = await rankCrafts(db, { ...Q, offset: 1 }, 'europe', NOW, stale);
  if (!first.ok || !again.ok) throw new Error('not ok');
  expect(again.items).toEqual(first.items.slice(1));
});
