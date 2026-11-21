// #52: the pure chart helpers of src/lib/ui/chart.ts, and package.json without a chart library.
import { describe, expect, test } from 'bun:test';
import { chartModule, moveCount, DAY_MS, HOUR_MS, type ChartModule } from '../support/chart.ts';
import { listedDependencies } from '../support/repo.ts';

// Loaded inside each test, so a missing module fails these tests without skipping the package.json one.
let loaded: ChartModule | undefined;
const load = async () => (loaded ??= await chartModule());

// A fixed, deliberately unaligned start: 2026-11-21 13:17:42.123 UTC.
const FROM = Date.UTC(2026, 10, 21, 13, 17, 42, 123);
const noSpace = (s: string) => s.replace(/\s+/g, '');

describe('scaleLinear', () => {
  test('given scaleLinear([0, 10], [0, 100]), 5 maps to 50 and 10 to 100', async () => {
    const chart = await load();
    const s = chart.scaleLinear([0, 10], [0, 100]);
    expect(s(5)).toBeCloseTo(50, 9);
    expect(s(10)).toBeCloseTo(100, 9);
  });

  test('given a zero-width domain scaleLinear([5, 5], [0, 100]), 5 maps to the middle 50', async () => {
    const chart = await load();
    expect(chart.scaleLinear([5, 5], [0, 100])(5)).toBeCloseTo(50, 9);
  });
});

describe('linePath', () => {
  test("given [{x:0,y:0},{x:10,y:5.555}], the path is 'M0,0L10,5.56' (whitespace aside)", async () => {
    const chart = await load();
    expect(noSpace(chart.linePath([{ x: 0, y: 0 }, { x: 10, y: 5.555 }]))).toBe('M0,0L10,5.56');
  });

  test('given a null y in the middle, the line breaks: the path has two M commands', async () => {
    const chart = await load();
    const d = chart.linePath([{ x: 0, y: 0 }, { x: 10, y: null }, { x: 20, y: 2 }]);
    expect(moveCount(d)).toBe(2);
  });

  test("given no points, the path is ''", async () => {
    const chart = await load();
    expect(chart.linePath([])).toBe('');
  });
});

describe('timeTicks', () => {
  function expectTicks(ticks: number[], from: number, to: number, max: number, unit: number) {
    expect(Array.isArray(ticks)).toBe(true);
    expect(ticks.length).toBeGreaterThan(0);
    expect(ticks.length).toBeLessThanOrEqual(max);
    for (let i = 1; i < ticks.length; i++) expect(ticks[i]).toBeGreaterThan(ticks[i - 1]);
    for (const t of ticks) {
      expect(t).toBeGreaterThanOrEqual(from);
      expect(t).toBeLessThanOrEqual(to);
      expect(t % unit).toBe(0);
    }
  }

  test('given timeTicks(from, from + 24 h, 6), at most 6 ascending values within the range, each a whole UTC hour', async () => {
    const chart = await load();
    const to = FROM + 24 * HOUR_MS;
    expectTicks(chart.timeTicks(FROM, to, 6), FROM, to, 6, HOUR_MS);
  });

  test('given a 30-day span, at most 6 ascending values within the range, each a UTC midnight', async () => {
    const chart = await load();
    const to = FROM + 30 * DAY_MS;
    expectTicks(chart.timeTicks(FROM, to, 6), FROM, to, 6, DAY_MS);
  });
});

describe('the repository', () => {
  test('package.json has no chart library dependency', () => {
    const banned = /^(@[^/]+\/)?(chart\.js|d3|echarts|apexcharts|recharts|plotly|uplot|layercake)([-.].*)?$/i;
    expect(listedDependencies().filter((name) => banned.test(name))).toEqual([]);
  });
});
