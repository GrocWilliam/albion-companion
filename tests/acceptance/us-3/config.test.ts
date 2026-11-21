// #3 criteria on src/lib/server/config.ts. run.sh unsets the config env vars, so `config` sees an empty environment.
import { describe, expect, test } from 'bun:test';
import { loadedConfig, loadParseConfig } from '../support/config.ts';

describe('parseConfig', () => {
  test('given parseConfig({}), it returns the defaults', async () => {
    const parseConfig = await loadParseConfig();
    const config = parseConfig({});
    expect(config.DATABASE_URL).toBe('postgres://albion:albion@localhost:5432/albion');
    expect(config.PORT).toBe(8080);
    expect(config.DEFAULT_SERVER).toBe('europe');
    expect(config.STALE_AFTER_HOURS).toBe(6);
    expect(config.DUMPS_DIR).toBe('tests/fixtures/dumps');
  });

  test('given PORT "9000", DEFAULT_SERVER "east" and STALE_AFTER_HOURS "3", it returns PORT 9000, east and 3', async () => {
    const parseConfig = await loadParseConfig();
    const config = parseConfig({ PORT: '9000', DEFAULT_SERVER: 'east', STALE_AFTER_HOURS: '3' });
    expect(config.PORT).toBe(9000);
    expect(config.DEFAULT_SERVER).toBe('east');
    expect(config.STALE_AFTER_HOURS).toBe(3);
  });

  test('given DEFAULT_SERVER "west", it returns west', async () => {
    const parseConfig = await loadParseConfig();
    expect(parseConfig({ DEFAULT_SERVER: 'west' }).DEFAULT_SERVER).toBe('west');
  });

  test('given DEFAULT_SERVER "mars", it throws', async () => {
    const parseConfig = await loadParseConfig();
    expect(() => parseConfig({ DEFAULT_SERVER: 'mars' })).toThrow();
  });

  test('given PORT "abc", it throws', async () => {
    const parseConfig = await loadParseConfig();
    expect(() => parseConfig({ PORT: 'abc' })).toThrow();
  });

  test('given a non-integer PORT "80.5", it throws', async () => {
    const parseConfig = await loadParseConfig();
    expect(() => parseConfig({ PORT: '80.5' })).toThrow();
  });

  test('given a STALE_AFTER_HOURS that is not positive ("0"), it throws', async () => {
    const parseConfig = await loadParseConfig();
    expect(() => parseConfig({ STALE_AFTER_HOURS: '0' })).toThrow();
  });

  test('config is parseConfig(process.env): defaults when the environment sets none of the variables', async () => {
    const config = await loadedConfig();
    expect(config.PORT).toBe(8080);
    expect(config.DEFAULT_SERVER).toBe('europe');
  });
});
