import { expect, test } from 'bun:test';
import { match } from './slug';

test('slug matcher accepts exactly 8 characters [A-Za-z0-9]', () => {
  expect(match('Zz9Zz9Zz')).toBe(true);
  expect(match('abc')).toBe(false);
  expect(match('Zz9Zz9Zz9')).toBe(false);
  expect(match('Zz9Zz9Z-')).toBe(false);
});
