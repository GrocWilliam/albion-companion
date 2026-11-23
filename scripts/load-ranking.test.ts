import { expect, test } from 'bun:test';
import { percentile } from './load-ranking';

test('percentile picks the nearest rank', () => {
  const v = Array.from({ length: 50 }, (_, i) => i + 1);
  expect(percentile(v, 50)).toBe(25);
  expect(percentile(v, 95)).toBe(48);
  expect(percentile([7], 95)).toBe(7);
});
