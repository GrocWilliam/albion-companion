// #85 criteria 1-4: GET /api/items with craftable=1, craftable=0 and invalid values, on the imported fixture.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { emptyDb, makeImport } from '../support/importer.ts';
import {
  idsOf,
  itemIdsInOrder,
  itemIdsWithRecipe,
  itemOf,
  itemsRowCount,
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
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
}, 60_000);

describe('craftable=1 lists only items with a recipe', () => {
  test('given the imported fixture, when craftable=1&limit=100 is requested, then the status is 200 and every returned item has a recipe', async () => {
    const r = await searchItems({ craftable: 1, limit: 100 });
    expect(r.status).toBe(200);
    const withRecipe = new Set(await itemIdsWithRecipe(sql));
    expect(idsOf(r).length).toBeGreaterThan(0);
    for (const id of idsOf(r)) expect(withRecipe.has(id)).toBe(true);
  });

  test('given the imported fixture, when craftable=1&limit=100 is requested, then total is the number of distinct items having a recipe', async () => {
    const r = await searchItems({ craftable: 1, limit: 100 });
    const expected = (await itemIdsWithRecipe(sql)).length;
    expect(expected).toBeLessThanOrEqual(100);
    expect(r.body.total).toBe(expected);
  });
});

describe('craftable=1 combined with a search', () => {
  test('given the imported fixture, when q=bag&craftable=1 is requested, then T4_BAG is in items', async () => {
    const r = await searchItems({ q: 'bag', craftable: 1 });
    expect(r.status).toBe(200);
    expect(itemOf(r, 'T4_BAG')).toBeDefined();
  });

  test('given the imported fixture, when q=T4_HIDE&craftable=1 is requested, then the raw resource T4_HIDE is not returned', async () => {
    // Guard: without the filter T4_HIDE is found, so the empty result below is the filter at work.
    const unfiltered = await searchItems({ q: 'T4_HIDE' });
    expect(idsOf(unfiltered)).toContain('T4_HIDE');

    const r = await searchItems({ q: 'T4_HIDE', craftable: 1 });
    expect(r.status).toBe(200);
    expect(idsOf(r)).not.toContain('T4_HIDE');
  });
});

describe('without the craftable filter nothing changes', () => {
  test('given the imported fixture, when limit=100 is requested without craftable, then the items are the first 100 of the items table, raw resources included', async () => {
    const r = await searchItemsRaw('limit=100');
    expect(r.status).toBe(200);
    expect(idsOf(r)).toEqual(await itemIdsInOrder(sql, 100));
    expect(idsOf(r)).toContain('T4_HIDE');
    expect(r.body.total).toBe(await itemsRowCount(sql));
  });

  test('given the imported fixture, when craftable=0 is requested, then the body equals the body without the parameter', async () => {
    const without = await searchItemsRaw('limit=100');
    const zero = await searchItemsRaw('craftable=0&limit=100');
    expect(zero.status).toBe(200);
    expect(zero.body).toEqual(without.body);
  });
});

describe('invalid craftable values', () => {
  for (const value of ['yes', '2', 'true']) {
    test(`given the imported fixture, when craftable=${value} is requested, then the status is 400 with a {code, message} body`, async () => {
      const r = await searchItemsRaw(`craftable=${value}`);
      expect(r.status).toBe(400);
      expect(r.body.code).toBe('invalid_query');
      expect(typeof r.body.message).toBe('string');
      expect(r.body.message.length).toBeGreaterThan(0);
    });
  }
});
