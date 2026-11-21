// #8 criteria on parseDumps (importer/parse.ts), run on the committed fixture tests/fixtures/dumps/ and on variations
// of it (one French name removed, one resource reference pointing to a missing id).
import { describe, expect, test } from 'bun:test';
import {
  fixtureDumps,
  formattedWithoutFrench,
  item,
  itemIds,
  itemsWithMissingResource,
  normalizeSearch,
  parseDumps,
  parsedFixture,
  recipesOf,
  type ParseResult,
} from '../support/dumps.ts';

// Parsed once, on first use, so a missing parser fails each test by name.
let cached: Promise<ParseResult> | undefined;
const fixture = () => (cached ??= parsedFixture());

describe('parseDumps on the fixture', () => {
  test('given the fixture files parsed, then unresolved is []', async () => {
    const parsed = await fixture();
    expect(parsed.unresolved).toEqual([]);
  });

  test('given the fixture files parsed, then the number of items is between 50 and 150', async () => {
    const parsed = await fixture();
    expect(parsed.items.length).toBeGreaterThanOrEqual(50);
    expect(parsed.items.length).toBeLessThanOrEqual(150);
  });

  test('given the parsed fixture, then it contains T4_BAG…T8_BAG, T4 and T6 leather jackets', async () => {
    const parsed = await fixture();
    const ids = itemIds(parsed);
    for (const id of [
      'T4_BAG',
      'T5_BAG',
      'T6_BAG',
      'T7_BAG',
      'T8_BAG',
      'T4_ARMOR_LEATHER_SET1',
      'T6_ARMOR_LEATHER_SET1',
    ]) {
      expect(ids).toContain(id);
    }
  });

  test('given the parsed fixture, then it contains T4–T6 MAIN_SWORD without suffix and with @1, @2, @3', async () => {
    const parsed = await fixture();
    const ids = itemIds(parsed);
    for (const base of ['T4_MAIN_SWORD', 'T5_MAIN_SWORD', 'T6_MAIN_SWORD']) {
      for (const suffix of ['', '@1', '@2', '@3']) expect(ids).toContain(base + suffix);
    }
  });

  test('given the parsed fixture, then T5_MAIN_SWORD@2 has tier 5, enchantment 2 and the category and subcategory of T5_MAIN_SWORD', async () => {
    const parsed = await fixture();
    const enchanted = item(parsed, 'T5_MAIN_SWORD@2');
    const base = item(parsed, 'T5_MAIN_SWORD');
    expect(enchanted).toBeDefined();
    expect(base).toBeDefined();
    expect(enchanted!.tier).toBe(5);
    expect(enchanted!.enchantment).toBe(2);
    expect(typeof base!.category).toBe('string');
    expect(base!.category).not.toBe('');
    expect(enchanted!.category).toBe(base!.category);
    expect(enchanted!.subcategory).toBe(base!.subcategory);
  });

  test('given the parsed fixture, then T4_BAG has tier 4, enchantment 0, an English name containing Bag and a French name containing Sac', async () => {
    const parsed = await fixture();
    const bag = item(parsed, 'T4_BAG');
    expect(bag).toBeDefined();
    expect(bag!.tier).toBe(4);
    expect(bag!.enchantment).toBe(0);
    expect(bag!.names.en).toContain('Bag');
    expect(bag!.names.fr).toContain('Sac');
  });

  test('given the parsed fixture, then T5_MAIN_SWORD@2 has a variant 0 recipe whose resources are positive counts of parsed items, one ending with @2', async () => {
    const parsed = await fixture();
    const recipes = recipesOf(parsed, 'T5_MAIN_SWORD@2');
    expect(recipes.map((r) => r.variant)).toContain(0);
    const ids = new Set(itemIds(parsed));
    const resources = recipes.flatMap((r) => r.resources);
    expect(resources.length).toBeGreaterThan(0);
    for (const res of resources) {
      expect(Number.isInteger(res.count)).toBe(true);
      expect(res.count as number).toBeGreaterThan(0);
      expect(ids.has(res.item_id)).toBe(true);
    }
    expect(resources.some((res) => res.item_id.endsWith('@2'))).toBe(true);
  });

  test('given the parsed fixture, then the French name of T4_MAIN_SWORD contains Épée and its searchNames.fr contains epee', async () => {
    const parsed = await fixture();
    const sword = item(parsed, 'T4_MAIN_SWORD');
    expect(sword).toBeDefined();
    expect(sword!.names.fr).toContain('Épée');
    expect(sword!.searchNames.fr).toContain('epee');
  });
});

describe('parseDumps on variations of the fixture', () => {
  test('given a formatted entry with no FR-FR value, then names.fr is null and searchNames.fr is normalizeSearch(names.en)', async () => {
    const { items, formatted } = fixtureDumps();
    const result = await parseDumps(items, formattedWithoutFrench(formatted, 'T4_BAG'));
    const bag = item(result, 'T4_BAG');
    expect(bag).toBeDefined();
    expect(bag!.names.fr).toBeNull();
    expect(typeof bag!.names.en).toBe('string');
    expect(bag!.searchNames.fr).toBe(await normalizeSearch(bag!.names.en));
  });

  test('given an item whose crafting requirement references an id absent from the input, then that id appears in unresolved', async () => {
    const missing = 'T4_ACCEPTANCE_MISSING_RESOURCE';
    const { items, formatted } = fixtureDumps();
    const result = await parseDumps(itemsWithMissingResource(items, 'T4_BAG', missing), formatted);
    expect(result.unresolved).toContain(missing);
  });
});
