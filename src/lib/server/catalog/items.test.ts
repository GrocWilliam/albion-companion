import { afterAll, beforeAll, expect, test } from 'bun:test';
import { startTestDb } from '../../../../scripts/test-db';
import { createDb } from '../db';
import { items, recipes } from '../db/schema';
import { getItem, listCategories, searchItems } from './items';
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
  expect(itemsQuerySchema.parse({})).toEqual({ lang: 'en', limit: 20, offset: 0 });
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
