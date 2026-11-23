import { expect, test } from 'bun:test';
import { buildCost, buildItemPower, compareBuilds } from './build';

test('two-handed counts twice', () => {
  const it = (slot: string, tier: number, twoHanded = false) => ({ slot, tier, enchantment: 0, quality: 1, twoHanded });
  expect(buildItemPower([it('mainhand', 6, true), it('head', 4)])).toBe(833.33);
  expect(buildItemPower([it('bag', 4)])).toBeNull();
});
test('cost excludes stale and null', () => {
  const now = new Date('2026-01-01T12:00:00Z');
  const c = buildCost(
    [
      { slot: 'head', itemId: 'a', price: 1000, date: '2026-01-01T11:00:00Z' },
      { slot: 'armor', itemId: 'b', price: 500, date: '2026-01-01T02:00:00Z' },
      { slot: 'shoes', itemId: 'c', price: null, date: null },
    ],
    now,
    6,
  );
  expect(c.total).toBe(1000);
  expect(c.partial).toBe(true);
  expect(c.items[2].excluded).toBe(true);
});
test('compare', () => {
  const rows = compareBuilds(
    [
      { itemPower: 700, stats: [] },
      { itemPower: 800, stats: [] },
      { itemPower: null, stats: [] },
    ],
    0,
  );
  expect(rows[0].diffs).toEqual([null, { abs: 100, pct: 14.29 }, null]);
  expect(rows[0].best).toEqual([1]);
  expect(() => compareBuilds([], 4)).toThrow(RangeError);
});
