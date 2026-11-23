// #120 criteria on src/lib/calc/itemPower.ts: the formula values, the RangeError rules and the module's source. Called
// directly (no server, no network, no database).
import { describe, expect, test } from 'bun:test';
import { powerImports, powerOf, powerSource } from '../support/item-power.ts';

describe('itemPower (src/lib/calc/itemPower.ts)', () => {
  test('given itemPower(4, 0, 1), then it returns 700', async () => {
    expect(await powerOf(4, 0, 1)).toBe(700);
  });

  test('given itemPower(8, 3, 5), then it returns 1500', async () => {
    expect(await powerOf(8, 3, 5)).toBe(1500);
  });

  test('given itemPower(5, 2, 2), then it returns 1020', async () => {
    expect(await powerOf(5, 2, 2)).toBe(1020);
  });

  test('given itemPower(1, 0, 3), then it returns 440', async () => {
    expect(await powerOf(1, 0, 3)).toBe(440);
  });

  test('given itemPower(6, 4, 4), then it returns 1360', async () => {
    expect(await powerOf(6, 4, 4)).toBe(1360);
  });

  const RANGE_ERRORS: Array<[string, number, number, number]> = [
    ['itemPower(9, 0, 1)', 9, 0, 1],
    ['itemPower(0, 0, 1)', 0, 0, 1],
    ['itemPower(4, 5, 1)', 4, 5, 1],
    ['itemPower(4, -1, 1)', 4, -1, 1],
    ['itemPower(4, 0, 0)', 4, 0, 0],
    ['itemPower(4, 0, 6)', 4, 0, 6],
    ['itemPower(4.5, 0, 1)', 4.5, 0, 1],
  ];

  for (const [call, tier, enchantment, quality] of RANGE_ERRORS) {
    test(`given ${call}, then it throws a RangeError`, async () => {
      await expect(powerOf(tier, enchantment, quality)).rejects.toThrow(RangeError);
    });
  }

  test('given src/lib/calc/itemPower.ts, then it has no import from lib/server', () => {
    expect(powerImports().filter((l) => /lib\/server/.test(l))).toEqual([]);
  });

  test('given src/lib/calc/itemPower.ts, then it imports nothing', () => {
    expect(powerImports()).toEqual([]);
  });

  test('given src/lib/calc/itemPower.ts, then its source has no Date.now', () => {
    expect(powerSource()).not.toContain('Date.now');
  });

  test('given src/lib/calc/itemPower.ts, then its source has no new Date(', () => {
    expect(powerSource()).not.toContain('new Date(');
  });
});
