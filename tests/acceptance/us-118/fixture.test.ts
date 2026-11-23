// #118 criteria on the dump fixture and the build fields module / docs.
import { describe, expect, test } from 'bun:test';
import { itemIds, parsedFixture, type ParseResult } from '../support/dumps.ts';
import {
  buildFields,
  buildFieldsDocRows,
  dumpsDocText,
  itemsInSlot,
  rawAttributesOnSlotItems,
  statsOf,
} from '../support/build-fields.ts';

let cached: Promise<ParseResult> | undefined;
const fixture = () => (cached ??= parsedFixture());

const SLOTS = ['mainhand', 'offhand', 'head', 'armor', 'shoes', 'cape', 'bag', 'mount', 'food', 'potion'];

const PREVIOUS_IDS = [
  'T4_HIDE', 'T5_HIDE', 'T6_HIDE', 'T7_HIDE', 'T8_HIDE', 'T4_METALBAR', 'T5_METALBAR', 'T6_METALBAR',
  'T4_METALBAR_LEVEL1@1', 'T5_METALBAR_LEVEL1@1', 'T6_METALBAR_LEVEL1@1', 'T4_METALBAR_LEVEL2@2',
  'T5_METALBAR_LEVEL2@2', 'T6_METALBAR_LEVEL2@2', 'T4_METALBAR_LEVEL3@3', 'T5_METALBAR_LEVEL3@3',
  'T6_METALBAR_LEVEL3@3', 'T3_LEATHER', 'T4_LEATHER', 'T5_LEATHER', 'T6_LEATHER', 'T7_LEATHER', 'T8_LEATHER',
  'T4_LEATHER_LEVEL1@1', 'T5_LEATHER_LEVEL1@1', 'T6_LEATHER_LEVEL1@1', 'T4_LEATHER_LEVEL2@2',
  'T5_LEATHER_LEVEL2@2', 'T6_LEATHER_LEVEL2@2', 'T4_LEATHER_LEVEL3@3', 'T5_LEATHER_LEVEL3@3',
  'T6_LEATHER_LEVEL3@3', 'T4_CLOTH', 'T5_CLOTH', 'T6_CLOTH', 'T7_CLOTH', 'T8_CLOTH', 'T1_FACTION_STEPPE_TOKEN_1',
  'T4_BAG', 'T5_BAG', 'T6_BAG', 'T7_BAG', 'T8_BAG', 'T4_ARMOR_LEATHER_SET1', 'T5_ARMOR_LEATHER_SET1',
  'T6_ARMOR_LEATHER_SET1', 'T4_MAIN_SWORD', 'T4_MAIN_SWORD@1', 'T4_MAIN_SWORD@2', 'T4_MAIN_SWORD@3',
  'T5_MAIN_SWORD', 'T5_MAIN_SWORD@1', 'T5_MAIN_SWORD@2', 'T5_MAIN_SWORD@3', 'T6_MAIN_SWORD', 'T6_MAIN_SWORD@1',
  'T6_MAIN_SWORD@2', 'T6_MAIN_SWORD@3',
];

const REQUIRED_IDS = [
  ...['T4_MAIN_SWORD', 'T5_MAIN_SWORD', 'T6_MAIN_SWORD'],
  ...['T4_2H_CLAYMORE', 'T5_2H_CLAYMORE', 'T6_2H_CLAYMORE'],
  ...['T4_OFF_SHIELD', 'T5_OFF_SHIELD', 'T6_OFF_SHIELD'],
  ...['T4_HEAD_LEATHER_SET1', 'T5_HEAD_LEATHER_SET1', 'T6_HEAD_LEATHER_SET1'],
  ...['T4_ARMOR_LEATHER_SET1', 'T5_ARMOR_LEATHER_SET1', 'T6_ARMOR_LEATHER_SET1'],
  ...['T4_SHOES_LEATHER_SET1', 'T5_SHOES_LEATHER_SET1', 'T6_SHOES_LEATHER_SET1'],
  ...['T4_CAPE', 'T5_CAPE', 'T6_CAPE'],
  ...['T4_BAG', 'T5_BAG', 'T6_BAG'],
];

describe('the extended dump fixture', () => {
  test('given the fixture parsed, then unresolved is [], the item count is between 50 and 300 and the old ids remain', async () => {
    const parsed = await fixture();
    expect(parsed.unresolved).toEqual([]);
    expect(parsed.items.length).toBeGreaterThanOrEqual(50);
    expect(parsed.items.length).toBeLessThanOrEqual(300);
    const ids = new Set(itemIds(parsed));
    expect(PREVIOUS_IDS.filter((id) => !ids.has(id))).toEqual([]);
  });

  test('given the parsed fixture, then each of the 10 slots has at least 3 items', async () => {
    const parsed = await fixture();
    for (const slot of SLOTS) {
      expect({ slot, count: itemsInSlot(parsed, slot).length >= 3 }).toEqual({ slot, count: true });
    }
  });

  test('given the parsed fixture, then main hand has 3 two-handed and 3 other items', async () => {
    const parsed = await fixture();
    const main = itemsInSlot(parsed, 'mainhand');
    expect(main.filter((i) => statsOf(i).twohanded === 'true').length).toBeGreaterThanOrEqual(3);
    expect(main.filter((i) => statsOf(i).twohanded !== 'true').length).toBeGreaterThanOrEqual(3);
  });

  test('given the parsed fixture, then the ids the story lists are present', async () => {
    const ids = new Set(itemIds(await fixture()));
    expect(REQUIRED_IDS.filter((id) => !ids.has(id))).toEqual([]);
  });

  test('given the parsed fixture, then each gear slot has an item with an @1 enchanted variant', async () => {
    const parsed = await fixture();
    const ids = new Set(itemIds(parsed));
    for (const slot of ['mainhand', 'offhand', 'head', 'armor', 'shoes', 'cape']) {
      const has = itemsInSlot(parsed, slot).some((i) => ids.has(`${i.itemId.split('@')[0]}@1`));
      expect({ slot, has }).toEqual({ slot, has: true });
    }
  });
});

describe('src/lib/calc/buildFields.ts', () => {
  test('given the module, then SLOTS, GEAR_SLOTS and THEMES are the documented arrays', async () => {
    const f = await buildFields();
    expect([...f.SLOTS]).toEqual(SLOTS);
    expect([...f.GEAR_SLOTS]).toEqual(['mainhand', 'offhand', 'head', 'armor', 'shoes', 'cape']);
    expect([...f.THEMES]).toEqual(['offence', 'defence', 'utility', 'movement', 'other']);
  });

  test('given STAT_FIELDS, then every theme is a THEME and at least one field is lower-is-better', async () => {
    const f = await buildFields();
    const entries = Object.entries(f.STAT_FIELDS);
    expect(entries.length).toBeGreaterThan(0);
    for (const [key, v] of entries) {
      expect({ key, ok: f.THEMES.includes(v.theme) }).toEqual({ key, ok: true });
      expect(typeof v.lowerIsBetter).toBe('boolean');
    }
    expect(entries.some(([, v]) => v.lowerIsBetter === true)).toBe(true);
  });

  test("given the fixture's items.json, then every STAT_FIELDS key is an @<key> attribute on a slot item", async () => {
    const f = await buildFields();
    const present = rawAttributesOnSlotItems(f.SLOTS);
    expect(Object.keys(f.STAT_FIELDS).filter((k) => !present.has(k))).toEqual([]);
  });
});

describe('docs/dumps.md Build fields', () => {
  test('given the docs, then the table has one row per STAT_FIELDS key with its theme and lower-is-better', async () => {
    const f = await buildFields();
    const rows = buildFieldsDocRows();
    expect(rows.map((r) => r.field).sort()).toEqual(Object.keys(f.STAT_FIELDS).sort());
    for (const r of rows) {
      const e = f.STAT_FIELDS[r.field];
      expect({ field: r.field, theme: r.theme }).toEqual({ field: r.field, theme: e.theme });
      expect({ field: r.field, lower: r.lower }).toEqual({ field: r.field, lower: e.lowerIsBetter ? 'yes' : 'no' });
    }
  });

  test('given the docs, then it mentions @slottype and @twohanded', () => {
    const text = dumpsDocText();
    expect(text).toContain('@slottype');
    expect(text).toContain('@twohanded');
  });
});
