// #10 criteria: item search at GET /api/items and listCategories.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { emptyDb, makeImport } from '../support/importer.ts';
import {
  categoryOf,
  deleteItem,
  idsOf,
  insertItemWithoutFrench,
  itemOf,
  itemsRowCount,
  listCategoriesOf,
  searchItems,
  searchItemsRaw,
} from '../support/catalog.ts';

const url = process.env.DATABASE_URL ?? '';
let sql: Sql;

beforeAll(async () => {
  if (!url) throw new Error('DATABASE_URL is not set');
  sql = connect(url);
  await emptyDb(sql);
  const r = await makeImport(url);
  if (r.code !== 0) throw new Error('import failed: ' + r.stderr);
});
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});

describe('search by name', () => {
  test('q=bag&lang=en finds T4_BAG with its fields', async () => {
    const r = await searchItems({ q: 'bag', lang: 'en' });
    expect(r.status).toBe(200);
    const bag = itemOf(r, 'T4_BAG');
    expect(bag).toBeDefined();
    expect(bag!.tier).toBe(4);
    expect(bag!.enchantment).toBe(0);
    expect(bag!.name).toContain('Bag');
    expect(bag!.icon).toBe('https://render.albiononline.com/v1/item/T4_BAG.png');
    expect(r.body.total).toBeGreaterThanOrEqual(5);
  });

  test('q=sac&lang=fr finds T4_BAG with a French name', async () => {
    const r = await searchItems({ q: 'sac', lang: 'fr' });
    expect(r.status).toBe(200);
    expect(itemOf(r, 'T4_BAG')?.name).toContain('Sac');
  });

  test('q=EPEE&lang=fr finds T4_MAIN_SWORD (accent- and case-insensitive)', async () => {
    const r = await searchItems({ q: 'EPEE', lang: 'fr' });
    expect(itemOf(r, 'T4_MAIN_SWORD')?.name).toContain('Épée');
  });

  test('q=bag&tier=4&lang=fr keeps T4_BAG with its French name', async () => {
    const r = await searchItems({ q: 'bag', tier: 4, lang: 'fr' });
    expect(r.status).toBe(200);
    const bag = itemOf(r, 'T4_BAG');
    expect(bag).toBeDefined();
    expect(bag!.name).toContain('Sac');
  });
});

describe('search by id and filters', () => {
  test('q=t5_main matches ids by prefix, enchanted ones included', async () => {
    const r = await searchItems({ q: 't5_main' });
    const ids = idsOf(r);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(id.startsWith('T5_MAIN')).toBe(true);
    expect(ids).toContain('T5_MAIN_SWORD');
    expect(ids).toContain('T5_MAIN_SWORD@3');
  });

  test('q=sword&enchantment=2 returns the .2 swords in id order', async () => {
    const r = await searchItems({ q: 'sword', enchantment: 2 });
    expect(r.status).toBe(200);
    for (const i of r.body.items) expect(i.enchantment).toBe(2);
    expect(idsOf(r)).toEqual(['T4_MAIN_SWORD@2', 'T5_MAIN_SWORD@2', 'T6_MAIN_SWORD@2']);
  });

  test('category filter keeps only that category', async () => {
    const row = await categoryOf(sql, 'T4_BAG');
    const r = await searchItems({ category: row!.category! });
    expect(r.status).toBe(200);
    expect(idsOf(r)).toContain('T4_BAG');
    for (const i of r.body.items) expect(i.category).toBe(row!.category);
  });

  test('a literal % matches nothing', async () => {
    const r = await searchItems({ q: '%' });
    expect(r.status).toBe(200);
    expect(r.body.total).toBe(0);
    expect(r.body.items).toEqual([]);
  });
});

describe('pagination', () => {
  test('limit=2 gives T4_BAG then T5_BAG, total unchanged; offset=2 starts at T6_BAG', async () => {
    const all = await searchItems({ q: 'bag' });
    const page = await searchItems({ q: 'bag', limit: 2 });
    expect(page.status).toBe(200);
    expect(idsOf(page)).toEqual(['T4_BAG', 'T5_BAG']);
    expect(page.body.total).toBe(all.body.total);
    const next = await searchItems({ q: 'bag', limit: 2, offset: 2 });
    expect(idsOf(next)[0]).toBe('T6_BAG');
  });

  test('no parameter: 20 items ordered by id, total = number of items rows', async () => {
    const r = await searchItemsRaw();
    expect(r.status).toBe(200);
    const ids = idsOf(r);
    expect(ids).toHaveLength(20);
    expect(ids).toEqual([...ids].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
    expect(r.body.total).toBe(await itemsRowCount(sql));
  });
});

describe('French fallback', () => {
  test('an item without French name is shown with its English name', async () => {
    const id = 'T4_ZZ_NOFR_TEST';
    await insertItemWithoutFrench(sql, id, 'Zzqx Plain Thing');
    try {
      const r = await searchItems({ q: 'zzqx', lang: 'fr' });
      expect(r.status).toBe(200);
      expect(itemOf(r, id)?.name).toBe('Zzqx Plain Thing');
    } finally {
      await deleteItem(sql, id);
    }
  });
});

describe('invalid queries', () => {
  for (const q of ['tier=9', 'tier=0', 'tier=abc', 'enchantment=5', 'lang=de', 'limit=0', 'limit=101', 'offset=-1']) {
    test(`${q} → 400 invalid_query`, async () => {
      const r = await searchItemsRaw(q);
      expect(r.status).toBe(400);
      expect(r.body.code).toBe('invalid_query');
      expect(typeof r.body.message).toBe('string');
      expect(r.body.message.length).toBeGreaterThan(0);
    });
  }
});

describe('listCategories', () => {
  test("includes T4_BAG's category with its subcategory", async () => {
    const row = await categoryOf(sql, 'T4_BAG');
    const cats = await listCategoriesOf(url);
    const cat = cats.find((c) => c.category === row!.category);
    expect(cat).toBeDefined();
    expect(cat!.subcategories).toContain(row!.subcategory!);
  });
});
