// #49: rateLimiter(limit, windowMs).hit(key)
import { expect, test } from 'bun:test';
import { rateLimiter } from '../../../src/lib/server/rate-limit.ts';

test('rateLimiter(3, 1000): 4 hits of "a" give true, true, true, false; "b" is separate; "a" is allowed again after 1 s', async () => {
  const limiter = rateLimiter(3, 1000);
  expect([limiter.hit('a'), limiter.hit('a'), limiter.hit('a'), limiter.hit('a')]).toEqual([true, true, true, false]);
  expect(limiter.hit('b')).toBe(true);
  // The window is real time: wait a little longer than it (no other way to observe the expiry).
  await Bun.sleep(1100);
  expect(limiter.hit('a')).toBe(true);
});
