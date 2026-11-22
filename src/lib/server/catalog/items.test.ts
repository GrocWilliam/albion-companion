import { afterAll, beforeAll, expect, test } from 'bun:test';
import { startTestDb } from '../../../../scripts/test-db';
import { createDb } from '../db';
import { items, recipes } from '../db/schema';
import { getItem, getItemNames, listCategories, searchItems } from './items';
import { itemsQuerySchema } from './query';

let stop: () => Promise<void> | void;
let db: ReturnType<typeof createDb>;
const base = { lang: 'en', limit: 20, offset: 0 } as const;

beforeAll(async () => {
  const t = await startTestDb();
  stop = t.stop;
  db = createDb(t.url);
  const row = (id: string, tier: number, en: string, fr: string | null, cat = 'c', sub = 's') => ({
    itemId: id,
    tier,
    enchantment: 0,
    category: cat,
    subcategory: sub,
    names: { en, fr },
    searchNames: { en: en.toLowerCase(), fr: (fr ?? en).toLowerCase() },
  });
  await db
    .insert(items)
    .values([row('T4_BAG', 4, 'Bag', 'Sac'), row('T5_BAG', 5, 'Bag', null), row('T4_X', 4, '50% off', null)]);
});
afterAll(async () => {
  await stop?.();
});

test('searches, falls back to english name, escapes wildcards', async () => {
  const fr = await searchItems(db, { ...base, lang: 'fr', q: 'bag' });
  expect(fr.items.map((i) => [i.id, i.name])).toEqual([
    ['T4_BAG', 'Sac'],
    ['T5_BAG', 'Bag'],
  ]);
  expect((await searchItems(db, { ...base, q: '%' })).total).toBe(1);
  expect((await searchItems(db, { ...base, q: '_' })).total).toBe(0);
  const page = await searchItems(db, { ...base, q: 'bag', limit: 1, offset: 1 });
  expect(page.items[0]?.id).toBe('T5_BAG');
  expect(page.total).toBe(2);
});

test('listCategories', async () => {
  expect(await listCategories(db)).toEqual([{ category: 'c', subcategories: ['s'] }]);
});

test('query schema', () => {
  expect(itemsQuerySchema.parse({})).toEqual({ lang: 'en', limit: 20, offset: 0, craftable: false });
  expect(itemsQuerySchema.parse({ craftable: '1' }).craftable).toBe(true);
  expect(itemsQuerySchema.parse({ craftable: '0' }).craftable).toBe(false);
  expect(itemsQuerySchema.safeParse({ craftable: 'yes' }).success).toBe(false);
  expect(itemsQuerySchema.safeParse({ tier: '9' }).success).toBe(false);
  expect(itemsQuerySchema.safeParse({ lang: 'de' }).success).toBe(false);
});

test('getItem returns the sheet with recipes and localized resources', async () => {
  await db.insert(recipes).values([
    { itemId: 'T4_BAG', variant: 1, resources: [{ item_id: 'T5_BAG', count: 2 }], outputCount: 1 },
    { itemId: 'T4_BAG', variant: 0, resources: [{ item_id: 'T4_BAG', count: 3 }], outputCount: 1 },
  ]);
  const fr = await getItem(db, 'T4_BAG', 'fr');
  expect(fr?.name).toBe('Sac');
  expect(fr?.recipes.map((r) => r.variant)).toEqual([0, 1]);
  expect(fr?.recipes[0]?.resources).toEqual([{ id: 'T4_BAG', name: 'Sac', count: 3 }]);
  expect(fr?.recipes[1]?.resources[0]?.name).toBe('Bag');
  const t5 = await getItem(db, 'T5_BAG', 'fr');
  expect(t5?.name).toBe('Bag');
  expect(t5?.names.fr).toBeNull();
  expect(t5?.recipes).toEqual([]);
  expect(await getItem(db, 'NOPE', 'en')).toBeNull();
});

test('craftable keeps only items with a recipe, and total counts them', async () => {
  await db.insert(items).values([
    {
      tier: 6,
      enchantment: 0,
      category: 'c',
      subcategory: 's',
      itemId: 'T6_CRAFT',
      names: { en: 'Craft', fr: null },
      searchNames: { en: 'craft', fr: 'craft' },
    },
    {
      tier: 6,
      enchantment: 0,
      category: 'c',
      subcategory: 's',
      itemId: 'T6_RAW',
      names: { en: 'Raw', fr: null },
      searchNames: { en: 'raw', fr: 'raw' },
    },
  ]);
  await db
    .insert(recipes)
    .values({ itemId: 'T6_CRAFT', variant: 0, resources: [{ item_id: 'T6_RAW', count: 1 }], outputCount: 1 });
  const all = await searchItems(db, { ...base, tier: 6 });
  expect(all.total).toBe(2);
  const crafted = await searchItems(db, { ...base, tier: 6, craftable: true });
  expect(crafted.items.map((i) => i.id)).toEqual(['T6_CRAFT']);
  expect(crafted.total).toBe(1);
  expect((await searchItems(db, { ...base, tier: 6, craftable: false })).total).toBe(2);
});

test('getItemNames: english, french with english fallback, unknown ids omitted, empty list', async () => {
  await db.insert(items).values({
    itemId: 'T7_NOFR',
    tier: 7,
    enchantment: 0,
    category: 'c',
    subcategory: 's',
    names: { en: 'English only', fr: null },
    searchNames: { en: 'english only', fr: 'english only' },
  });
  expect(await getItemNames(db, ['T4_BAG', 'NOPE'], 'en')).toEqual({ T4_BAG: 'Bag' });
  expect(await getItemNames(db, ['T4_BAG', 'NOPE'], 'fr')).toEqual({ T4_BAG: 'Sac' });
  expect(await getItemNames(db, ['T7_NOFR'], 'fr')).toEqual({ T7_NOFR: 'English only' });
  expect(await getItemNames(db, [], 'en')).toEqual({});
});
