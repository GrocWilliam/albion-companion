import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { normalizeSearch } from '../src/lib/text';
import { itemIdOf, parseDumps, type ParseResult } from './parse';

const FIXTURE = join(import.meta.dir, '../tests/fixtures/dumps');
const fixture = () => ({
  items: JSON.parse(readFileSync(join(FIXTURE, 'items.json'), 'utf8')),
  formatted: JSON.parse(readFileSync(join(FIXTURE, 'formatted/items.json'), 'utf8')),
});

const item = (r: ParseResult, id: string) => r.items.find((i) => i.itemId === id);
const recipes = (r: ParseResult, id: string) => r.recipes.filter((x) => x.itemId === id);

/** A minimal dump with the given items under `simpleitem`, and formatted names for the given ids. */
function dump(entries: Record<string, unknown>[], names: Record<string, Record<string, string> | null> = {}) {
  return {
    items: { '?xml': { '@version': '1.0' }, items: { '@xmlns:xsi': 'x', shopcategories: {}, simpleitem: entries } },
    formatted: Object.entries(names).map(([UniqueName, LocalizedNames]) => ({ UniqueName, LocalizedNames })),
  };
}

describe('itemIdOf', () => {
  test('appends @n for enchanted levels only', () => {
    expect(itemIdOf('T5_METALBAR_LEVEL2', 2)).toBe('T5_METALBAR_LEVEL2@2');
    expect(itemIdOf('T5_METALBAR', 0)).toBe('T5_METALBAR');
  });
});

describe('parseDumps on the fixture', () => {
  const { items, formatted } = fixture();
  const parsed = parseDumps(items, formatted);
  const ids = new Set(parsed.items.map((i) => i.itemId));

  test('resolves every resource and stays in the 50–150 item range', () => {
    expect(parsed.unresolved).toEqual([]);
    expect(parsed.items.length).toBeGreaterThanOrEqual(50);
    expect(parsed.items.length).toBeLessThanOrEqual(150);
    expect(ids.size).toBe(parsed.items.length);
  });

  test('every recipe resource is a parsed item with a positive integer count', () => {
    for (const r of parsed.recipes) {
      expect(r.resources.length).toBeGreaterThan(0);
      for (const res of r.resources) {
        expect(ids.has(res.item_id)).toBe(true);
        expect(Number.isInteger(res.count) && res.count > 0).toBe(true);
      }
    }
  });

  test('enchanted equipment rows inherit tier and category and use their own requirements and stats', () => {
    const base = item(parsed, 'T5_MAIN_SWORD')!;
    const enchanted = item(parsed, 'T5_MAIN_SWORD@2')!;
    expect(base).toMatchObject({ tier: 5, enchantment: 0, category: 'weapons', subcategory: 'sword' });
    expect(enchanted).toMatchObject({ tier: 5, enchantment: 2, category: 'weapons', subcategory: 'sword' });
    expect(base.stats.itempower).toBe('800');
    expect(enchanted.stats.itempower).toBe('1000');
    expect(enchanted.stats.tier).toBeUndefined();
    expect(enchanted.stats.shopsubcategory2).toBe('sword_sword');
    expect(recipes(parsed, 'T5_MAIN_SWORD@2')).toEqual([
      {
        itemId: 'T5_MAIN_SWORD@2',
        variant: 0,
        resources: [
          { item_id: 'T5_METALBAR_LEVEL2@2', count: 16 },
          { item_id: 'T5_LEATHER_LEVEL2@2', count: 8 },
        ],
        outputCount: 1,
        craftTime: 2.5,
        station: 'sword',
      },
    ]);
    expect(ids.has('T5_MAIN_SWORD@4')).toBe(false);
  });

  test('enchanted resources are their own entries mapped to <name>@<n>', () => {
    expect(item(parsed, 'T5_METALBAR_LEVEL2@2')).toMatchObject({
      tier: 5,
      enchantment: 2,
      category: 'crafting',
      subcategory: 'refinedresources',
      names: { en: 'Rare Titanium Steel Bar' },
    });
    expect(ids.has('T5_METALBAR_LEVEL2')).toBe(false);
  });

  test('an array of craftingrequirements gives variants 0..n', () => {
    const leather = recipes(parsed, 'T5_LEATHER');
    expect(leather.map((r) => r.variant)).toEqual([0, 1]);
    expect(leather[1].resources.map((r) => r.item_id)).toContain('T1_FACTION_STEPPE_TOKEN_1');
  });

  test('names come from EN-US and FR-FR, search names are normalized', () => {
    const sword = item(parsed, 'T4_MAIN_SWORD')!;
    expect(sword.names).toEqual({ en: "Adept's Broadsword", fr: "Épée large de l'adepte" });
    expect(sword.searchNames).toEqual({ en: "adept's broadsword", fr: "epee large de l'adepte" });
    expect(item(parsed, 'T4_BAG')!.names.fr).toContain('Sac');
  });
});

describe('parseDumps on hand-made input', () => {
  const ore = { '@uniquename': 'T4_ORE', '@tier': '4', '@shopcategory': 'crafting', '@shopsubcategory1': 'resources' };

  test('a missing FR-FR gives a null French name and the English search name', () => {
    const { items, formatted } = dump([ore], { T4_ORE: { 'EN-US': 'Iron Ore' } });
    const row = parseDumps(items, formatted).items[0];
    expect(row.names).toEqual({ en: 'Iron Ore', fr: null });
    expect(row.searchNames.fr).toBe(normalizeSearch('Iron Ore'));
  });

  test('an item missing from the formatted dump falls back to its unique name', () => {
    const { items, formatted } = dump([ore], { T4_ORE: null });
    expect(parseDumps(items, formatted).items[0].names).toEqual({ en: 'T4_ORE', fr: null });
  });

  test('the tier falls back to the T<n>_ prefix, else null', () => {
    const { items, formatted } = dump([{ '@uniquename': 'T3_THING' }, { '@uniquename': 'SKIN_X' }]);
    expect(parseDumps(items, formatted).items.map((i) => i.tier)).toEqual([3, null]);
  });

  test('unresolved resources are listed once, sorted, and their recipe is left out', () => {
    const bar = (name: string, resources: string[]) => ({
      '@uniquename': name,
      craftingrequirements: [
        { '@time': '1', craftresource: resources.map((r) => ({ '@uniquename': r, '@count': '2' })) },
        { '@time': '1', '@amountcrafted': '5', craftresource: { '@uniquename': 'T4_ORE', '@count': '3' } },
      ],
    });
    const { items, formatted } = dump([ore, bar('T4_BAR', ['T4_ORE', 'Z_MISSING']), bar('T5_BAR', ['A_MISSING'])]);
    const result = parseDumps(items, formatted);
    expect(result.unresolved).toEqual(['A_MISSING', 'Z_MISSING']);
    expect(result.recipes.map((r) => [r.itemId, r.variant, r.outputCount])).toEqual([
      ['T4_BAR', 1, 5],
      ['T5_BAR', 1, 5],
    ]);
  });

  test('an enchanted reference without its item is unresolved under its @n id', () => {
    const sword = {
      '@uniquename': 'T4_SWORD',
      craftingrequirements: {
        craftresource: { '@uniquename': 'T4_ORE_LEVEL1', '@enchantmentlevel': '1', '@count': '1' },
      },
    };
    const { items, formatted } = dump([ore, sword]);
    expect(parseDumps(items, formatted).unresolved).toEqual(['T4_ORE_LEVEL1@1']);
  });

  test('rejects malformed input', () => {
    expect(() => parseDumps(null, [])).toThrow();
    expect(() => parseDumps(dump([ore]).items, {})).toThrow();
    const bad = dump([{ ...ore, craftingrequirements: { craftresource: { '@uniquename': 'X', '@count': '-1' } } }]);
    expect(() => parseDumps(bad.items, bad.formatted)).toThrow(/items\.simpleitem\[0\]/);
    const noName = dump([{ '@tier': '4' }]);
    expect(() => parseDumps(noName.items, noName.formatted)).toThrow();
  });
});

describe('typed build stats', () => {
  test('slot, twoHanded and values sit next to the raw strings', () => {
    const { items, formatted } = fixture();
    const r = parseDumps(items, formatted);
    const sword = item(r, 'T4_MAIN_SWORD')!;
    expect(sword.stats.slot).toBe('mainhand');
    expect(sword.stats.twoHanded).toBe(false);
    expect(item(r, 'T4_2H_CLAYMORE')!.stats.twoHanded).toBe(true);
    const bar = item(r, 'T4_METALBAR')!;
    expect(bar.stats.slot).toBeUndefined();
    expect(bar.stats.values).toEqual({ weight: 0.51 });
    expect(bar.stats.itemvalue).toBe('16');
  });

  test('drops non-finite values and an unknown slot, enchantment overrides', () => {
    const { items, formatted } = dump([
      {
        '@uniquename': 'T4_X',
        '@slottype': 'hat',
        '@weight': '2',
        '@itempower': 'abc',
        enchantments: { enchantment: { '@enchantmentlevel': '1', '@weight': '3' } },
      },
    ]);
    const r = parseDumps(items, formatted);
    expect(item(r, 'T4_X')!.stats.slot).toBeUndefined();
    expect(item(r, 'T4_X')!.stats.values).toEqual({ weight: 2 });
    expect(item(r, 'T4_X@1')!.stats.values).toEqual({ weight: 3 });
  });
});
