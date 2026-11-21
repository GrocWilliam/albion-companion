import { describe, expect, test } from 'bun:test';
import { linePath, niceTicks, scaleLinear, timeTicks } from './chart';

const HOUR = 3_600_000;
const DAY = 86_400_000;
const FROM = Date.UTC(2026, 10, 21, 13, 17, 42, 123);

describe('scaleLinear', () => {
  test('maps the domain onto the range', () => {
    const s = scaleLinear([0, 10], [0, 100]);
    expect(s(5)).toBe(50);
    expect(s(10)).toBe(100);
    expect(s(0)).toBe(0);
  });
  test('handles an inverted range (SVG y axis)', () => expect(scaleLinear([0, 10], [100, 0])(2)).toBe(80));
  test('a zero-width domain maps to the middle', () => expect(scaleLinear([5, 5], [0, 100])(5)).toBe(50));
});

describe('linePath', () => {
  test('rounds to 2 decimals', () =>
    expect(
      linePath([
        { x: 0, y: 0 },
        { x: 10, y: 5.555 },
      ]),
    ).toBe('M0,0L10,5.56'));
  test('a null y starts a new subpath', () =>
    expect(
      linePath([
        { x: 0, y: 0 },
        { x: 10, y: null },
        { x: 20, y: 2 },
      ]),
    ).toBe('M0,0M20,2'));
  test('leading nulls are skipped', () =>
    expect(
      linePath([
        { x: 0, y: null },
        { x: 1, y: 1 },
        { x: 2, y: 2 },
      ]),
    ).toBe('M1,1L2,2'));
  test('no points gives an empty path', () => expect(linePath([])).toBe(''));
});

function check(ticks: number[], from: number, to: number, max: number, unit: number) {
  expect(ticks.length).toBeGreaterThan(0);
  expect(ticks.length).toBeLessThanOrEqual(max);
  ticks.forEach((t, i) => {
    expect(t % unit).toBe(0);
    expect(t).toBeGreaterThanOrEqual(from);
    expect(t).toBeLessThanOrEqual(to);
    if (i) expect(t).toBeGreaterThan(ticks[i - 1]);
  });
}

describe('timeTicks', () => {
  test('24 hours: whole hours', () => check(timeTicks(FROM, FROM + 24 * HOUR, 6), FROM, FROM + 24 * HOUR, 6, HOUR));
  test('2 days: still hours', () => check(timeTicks(FROM, FROM + 2 * DAY, 6), FROM, FROM + 2 * DAY, 6, HOUR));
  test('7 days: midnights', () => check(timeTicks(FROM, FROM + 7 * DAY, 6), FROM, FROM + 7 * DAY, 6, DAY));
  test('30 days: midnights', () => check(timeTicks(FROM, FROM + 30 * DAY, 6), FROM, FROM + 30 * DAY, 6, DAY));
  test('5 years: midnights, at most count', () =>
    check(timeTicks(FROM, FROM + 1800 * DAY, 6), FROM, FROM + 1800 * DAY, 6, DAY));
  test('invalid input gives no ticks', () => {
    expect(timeTicks(10, 0, 6)).toEqual([]);
    expect(timeTicks(0, 10, 0)).toEqual([]);
  });
});

describe('niceTicks', () => {
  test('covers the range with round steps', () => expect(niceTicks(4000, 4047, 5)).toEqual([4000, 4020, 4040, 4060]));
  test('decimals stay clean', () => expect(niceTicks(0.1, 0.3, 3)).toEqual([0.1, 0.2, 0.3]));
  test('a single value gives one tick', () => expect(niceTicks(7, 7, 5)).toEqual([7]));
});
