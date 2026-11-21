import { expect, test } from 'bun:test';
import { ttlCache } from './cache';

test('evicts the oldest beyond maxEntries', () => {
  const c = ttlCache<number>(1000, 2);
  c.set('a', 1);
  c.set('b', 2);
  c.set('c', 3);
  expect(c.get('a')).toBeUndefined();
  expect(c.get('c')).toBe(3);
});

test('ttl 0 stores nothing', () => {
  const c = ttlCache<number>(0, 2);
  c.set('a', 1);
  expect(c.get('a')).toBeUndefined();
});
