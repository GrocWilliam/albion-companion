// #11 criteria: the item sheet at GET /api/items/:id.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { emptyDb, makeImport } from '../support/importer.ts';
import { deleteItem, getItemSheet, insertItemWithoutFrench, itemWithoutRecipe } from '../support/catalog.ts';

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

describe('sheet of T5_MAIN_SWORD@2', () => {
  test('200 with id, tier, enchantment, icon, both names and at least one recipe', async () => {
    const r = await getItemSheet('T5_MAIN_SWORD@2');
    expect(r.status).toBe(200);
    expect(r.body.id).toBe('T5_MAIN_SWORD@2');
    expect(r.body.tier).toBe(5);
    expect(r.body.enchantment).toBe(2);
    expect(r.body.icon).toBe('https://render.albiononline.com/v1/item/T5_MAIN_SWORD@2.png');
    expect(r.body.names.en.length).toBeGreaterThan(0);
    expect(r.body.names.fr.length).toBeGreaterThan(0);
    expect(r.body.recipes.length).toBeGreaterThanOrEqual(1);
  });

  test('first recipe has variant 0, outputCount >= 1, valid resources, one ending with @2', async () => {
    const r = await getItemSheet('T5_MAIN_SWORD@2');
    const first = r.body.recipes[0];
    expect(first.variant).toBe(0);
    expect(first.outputCount).toBeGreaterThanOrEqual(1);
    expect(first.resources.length).toBeGreaterThan(0);
    for (const res of first.resources) {
      expect(typeof res.id).toBe('string');
      expect(res.id.length).toBeGreaterThan(0);
      expect(res.name.length).toBeGreaterThan(0);
      expect(Number.isInteger(res.count)).toBe(true);
      expect(res.count).toBeGreaterThan(0);
    }
    const all = r.body.recipes.flatMap((x: any) => x.resources);
    expect(all.some((x: any) => x.id.endsWith('@2'))).toBe(true);
  });

  test('recipes are ordered by variant', async () => {
    const r = await getItemSheet('T5_MAIN_SWORD@2');
    const variants = r.body.recipes.map((x: any) => x.variant);
    expect(variants).toEqual([...variants].sort((a: number, b: number) => a - b));
  });

  test('lang=fr gives the French name and French resource names', async () => {
    const en = await getItemSheet('T5_MAIN_SWORD@2');
    const fr = await getItemSheet('T5_MAIN_SWORD@2', 'lang=fr');
    expect(fr.status).toBe(200);
    expect(fr.body.name).toBe(fr.body.names.fr);
    expect(en.body.name).toBe(en.body.names.en);
    const rows = await sql`select resources from recipes where item_id = 'T5_MAIN_SWORD@2' and variant = 0`;
    const first = fr.body.recipes[0].resources[0];
    const [row] = await sql`select names from items where item_id = ${first.id}`;
    if (row?.names?.fr) expect(first.name).toBe(row.names.fr);
    expect(rows.length).toBe(1);
    expect(fr.body.recipes[0].resources.map((x: any) => x.name)).not.toEqual(
      en.body.recipes[0].resources.map((x: any) => x.name),
    );
  });
});

describe('other items', () => {
  test('T4_BAG in French: name has Sac, names.en has Bag', async () => {
    const r = await getItemSheet('T4_BAG', 'lang=fr');
    expect(r.status).toBe(200);
    expect(r.body.name).toContain('Sac');
    expect(r.body.names.en).toContain('Bag');
  });

  test('an item with no crafting requirements has recipes []', async () => {
    const id = await itemWithoutRecipe(sql);
    expect(id).toBeDefined();
    const r = await getItemSheet(id!);
    expect(r.status).toBe(200);
    expect(r.body.recipes).toEqual([]);
  });

  test('an item without a French name falls back to English, names.fr stays null', async () => {
    const id = 'ZZ_TEST_NOFR';
    await insertItemWithoutFrench(sql, id, 'Test Nofr Thing');
    try {
      const r = await getItemSheet(id, 'lang=fr');
      expect(r.status).toBe(200);
      expect(r.body.name).toBe(r.body.names.en);
      expect(r.body.names.en).toBe('Test Nofr Thing');
      expect(r.body.names.fr).toBeNull();
    } finally {
      await deleteItem(sql, id);
    }
  });
});

describe('errors', () => {
  test('unknown id: 404 item_not_found with a message', async () => {
    const r = await getItemSheet('NOPE');
    expect(r.status).toBe(404);
    expect(r.body.code).toBe('item_not_found');
    expect(r.body.message.length).toBeGreaterThan(0);
  });

  test('lang=de: 400 invalid_query', async () => {
    const r = await getItemSheet('T4_BAG', 'lang=de');
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('invalid_query');
  });
});
