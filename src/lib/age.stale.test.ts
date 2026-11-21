import { expect, test } from 'bun:test';
import { isStale } from './age';

const now = new Date('2026-01-01T12:00:00Z');
const ago = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();

test('isStale', () => {
  expect(isStale(null, 6, now)).toBe(true);
  expect(isStale(ago(420), 6, now)).toBe(true);
  expect(isStale(ago(359), 6, now)).toBe(false);
  expect(isStale(ago(360), 6, now)).toBe(false);
});
