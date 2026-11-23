import { describe, expect, test } from 'bun:test';
import { itemPower } from './itemPower';

describe('itemPower', () => {
  test('adds the tier, enchantment and quality bonus to 300', () => {
    expect(itemPower(1, 0, 1)).toBe(400);
    expect(itemPower(4, 0, 1)).toBe(700);
    expect(itemPower(8, 4, 5)).toBe(1600);
  });

  test('quality bonus is 0, 20, 40, 60, 100 for qualities 1 to 5', () => {
    expect([1, 2, 3, 4, 5].map((q) => itemPower(4, 0, q) - itemPower(4, 0, 1))).toEqual([0, 20, 40, 60, 100]);
  });

  test('accepts the bounds: tier 1 and 8, enchantment 0 and 4, quality 1 and 5', () => {
    expect(itemPower(1, 0, 1)).toBe(400);
    expect(itemPower(8, 4, 5)).toBe(1600);
  });

  test.each([
    [9, 0, 1],
    [0, 0, 1],
    [4, 5, 1],
    [4, -1, 1],
    [4, 0, 0],
    [4, 0, 6],
    [4.5, 0, 1],
    [4, 0.5, 1],
    [4, 0, 2.5],
    [Number.NaN, 0, 1],
    [Number.POSITIVE_INFINITY, 0, 1],
  ])('throws a RangeError for (%p, %p, %p)', (tier, enchantment, quality) => {
    expect(() => itemPower(tier, enchantment, quality)).toThrow(RangeError);
  });
});
