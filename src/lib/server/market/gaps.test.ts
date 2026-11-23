import { describe, expect, test } from 'bun:test';
import { gapsQuerySchema } from './query';

describe('gapsQuerySchema', () => {
  test('defaults', () => {
    expect(gapsQuerySchema.parse({ item: 'T4_BAG' })).toEqual({
      item: 'T4_BAG',
      quality: 1,
      premium: false,
      lang: 'en',
      limit: 20,
      offset: 0,
    });
  });
  test('needs exactly one of item and category', () => {
    expect(gapsQuerySchema.safeParse({}).success).toBe(false);
    expect(gapsQuerySchema.safeParse({ item: 'a', category: 'b' }).success).toBe(false);
  });
  test('rejects bad values', () => {
    for (const bad of [
      { quality: '6' },
      { limit: '0' },
      { limit: '101' },
      { offset: '-1' },
      { premium: 'yes' },
      { lang: 'de' },
      { server: 'mars' },
    ])
      expect(gapsQuerySchema.safeParse({ item: 'a', ...bad }).success).toBe(false);
  });
});
