// #47 criteria on parseConfig (PRICE_CACHE_SECONDS) and isStale (src/lib/age.ts): pure functions, no server.
import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { loadParseConfig } from '../support/config.ts';
import { ROOT } from '../support/repo.ts';

describe('given parseConfig', () => {
  test('PRICE_CACHE_SECONDS defaults to 120', async () => {
    const parseConfig = await loadParseConfig();
    expect(parseConfig({}).PRICE_CACHE_SECONDS).toBe(120);
  });
  test("PRICE_CACHE_SECONDS '0' gives 0 (the cache is disabled)", async () => {
    const parseConfig = await loadParseConfig();
    expect(parseConfig({ PRICE_CACHE_SECONDS: '0' }).PRICE_CACHE_SECONDS).toBe(0);
  });
  test("PRICE_CACHE_SECONDS '-1' and 'abc' throw", async () => {
    const parseConfig = await loadParseConfig();
    expect(() => parseConfig({ PRICE_CACHE_SECONDS: '-1' })).toThrow();
    expect(() => parseConfig({ PRICE_CACHE_SECONDS: 'abc' })).toThrow();
  });
});

describe('given now, when isStale is called with a 6 hour limit', () => {
  const now = new Date('2026-11-21T12:00:00.000Z');
  const before = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const H = 3_600_000;
  const MIN = 60_000;
  const load = async () => {
    const { isStale } = await import(join(ROOT, 'src/lib/age.ts'));
    if (typeof isStale !== 'function') throw new Error('src/lib/age.ts does not export isStale()');
    return isStale as (date: string | null, staleAfterHours: number, now: Date) => boolean;
  };

  test('a null date is stale', async () => {
    expect((await load())(null, 6, now)).toBe(true);
  });
  test('a date 7 h before now is stale', async () => {
    expect((await load())(before(7 * H), 6, now)).toBe(true);
  });
  test('a date 5 h 59 min before now is not stale', async () => {
    expect((await load())(before(5 * H + 59 * MIN), 6, now)).toBe(false);
  });
  test('a date exactly 6 h before now is not stale', async () => {
    expect((await load())(before(6 * H), 6, now)).toBe(false);
  });
});
