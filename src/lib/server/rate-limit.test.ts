import { expect, test } from 'bun:test';
import { rateLimiter } from './rate-limit';

test('limits per key within the window', () => {
  let t = 0;
  const l = rateLimiter(2, 100, () => t);
  expect([l.hit('a'), l.hit('a'), l.hit('a'), l.hit('b')]).toEqual([true, true, false, true]);
  t = 101;
  expect(l.hit('a')).toBe(true);
});
