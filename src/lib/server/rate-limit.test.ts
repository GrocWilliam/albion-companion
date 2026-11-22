import { expect, test } from 'bun:test';
import { craftEvaluateLimiter, rateLimiter } from './rate-limit';

test('limits per key within the window', () => {
  let t = 0;
  const l = rateLimiter(2, 100, () => t);
  expect([l.hit('a'), l.hit('a'), l.hit('a'), l.hit('b')]).toEqual([true, true, false, true]);
  t = 101;
  expect(l.hit('a')).toBe(true);
});

test('craftEvaluateLimiter allows 30 per client', () => {
  const results = Array.from({ length: 31 }, () => craftEvaluateLimiter.hit('unit-test-client'));
  expect(results.slice(0, 30).every(Boolean)).toBe(true);
  expect(results[30]).toBe(false);
});
