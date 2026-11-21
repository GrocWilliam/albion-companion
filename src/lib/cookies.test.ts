import { expect, test } from 'bun:test';
import { cookieString, ONE_YEAR } from './cookies';
import { isServer } from './servers';

test('cookieString sets path / and a one-year max-age', () => {
  expect(cookieString('lang', 'fr')).toBe(`lang=fr; path=/; max-age=${ONE_YEAR}; samesite=lax`);
  expect(ONE_YEAR).toBe(31536000);
});

test('isServer accepts europe, west, east only', () => {
  expect(['europe', 'west', 'east'].every(isServer)).toBe(true);
  expect(isServer('mars')).toBe(false);
  expect(isServer(undefined)).toBe(false);
});
