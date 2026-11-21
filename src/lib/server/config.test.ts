import { describe, expect, test } from 'bun:test';
import { parseConfig } from './config';

describe('parseConfig', () => {
  test('returns the defaults for an empty environment', () => {
    expect(parseConfig({})).toEqual({
      DATABASE_URL: 'postgres://albion:albion@localhost:5432/albion',
      PORT: 8080,
      DEFAULT_SERVER: 'europe',
      STALE_AFTER_HOURS: 6,
      PRICE_CACHE_SECONDS: 120,
      DUMPS_DIR: 'tests/fixtures/dumps',
    });
  });

  test('coerces numeric strings and accepts every server', () => {
    const config = parseConfig({ PORT: '9000', DEFAULT_SERVER: 'east', STALE_AFTER_HOURS: '3' });
    expect(config.PORT).toBe(9000);
    expect(config.DEFAULT_SERVER).toBe('east');
    expect(config.STALE_AFTER_HOURS).toBe(3);
    expect(parseConfig({ DEFAULT_SERVER: 'west' }).DEFAULT_SERVER).toBe('west');
    expect(parseConfig({ STALE_AFTER_HOURS: '0.5' }).STALE_AFTER_HOURS).toBe(0.5);
  });

  test('keeps given strings and treats empty strings as unset', () => {
    const config = parseConfig({ DATABASE_URL: 'postgres://x@db:5432/y', DUMPS_DIR: '/dumps', PORT: '' });
    expect(config.DATABASE_URL).toBe('postgres://x@db:5432/y');
    expect(config.DUMPS_DIR).toBe('/dumps');
    expect(config.PORT).toBe(8080);
  });

  test.each([
    { DEFAULT_SERVER: 'mars' },
    { PORT: 'abc' },
    { PORT: '80.5' },
    { PORT: '70000' },
    { STALE_AFTER_HOURS: '0' },
    { STALE_AFTER_HOURS: '-2' },
    { STALE_AFTER_HOURS: 'soon' },
  ])('throws on %o', (env) => {
    expect(() => parseConfig(env)).toThrow();
  });
});
