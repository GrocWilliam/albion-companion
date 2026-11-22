// #82 criteria on the constants file, the city bonuses file, the loading and the docs.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { doc } from '../support/docs.ts';
import {
  aboutText, cityBonusPairs, cityBonusesFile, constantRows, constantsFile, dataRunCount, emptyGameConstants, importIfEmpty,
} from '../support/game-constants.ts';
import { emptyDb, makeImport, tableContents } from '../support/importer.ts';

const KEYS = [
  'market_tax_premium', 'market_tax_standard', 'order_setup_fee', 'rrr_base', 'rrr_city_bonus', 'rrr_focus',
  'rrr_focus_city_bonus', 'station_fee_factor', 'station_usage_fee_default', 'low_volume_threshold',
];
const DEFAULTS: Record<string, number> = {
  market_tax_premium: 0.04, market_tax_standard: 0.08, order_setup_fee: 0.025, rrr_base: 0.152, rrr_city_bonus: 0.367,
  rrr_focus: 0.435, rrr_focus_city_bonus: 0.539, station_fee_factor: 0.1125, station_usage_fee_default: 400,
  low_volume_threshold: 10,
};
const CITIES = ['Bridgewatch', 'Caerleon', 'Fort Sterling', 'Lymhurst', 'Martlock', 'Thetford', 'Brecilien'];
const minutes = (n: number) => n * 60_000;
const url = process.env.DATABASE_URL ?? '';
let sql: Sql;
beforeAll(() => {
  if (!url) throw new Error('DATABASE_URL is not set: run.sh could not start the test database');
  sql = connect(url);
});
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});

describe('given importer/game-constants.json', () => {
  test('when it is read, then it holds exactly the 10 keys, each once, with a source and a valid past date', () => {
    const rows = constantsFile();
    expect(rows.map((r) => r.key).sort()).toEqual([...KEYS].sort());
    const today = new Date().toISOString().slice(0, 10);
    for (const r of rows) {
      expect(r.source === 'default' || r.source.startsWith('https://wiki.albiononline.com/')).toBe(true);
      expect(r.effective_from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(new Date(r.effective_from + 'T00:00:00Z').toISOString().slice(0, 10)).toBe(r.effective_from);
      expect(r.effective_from <= today).toBe(true);
    }
  });

  test('when a row has source "default", then its value is the default', () => {
    for (const r of constantsFile().filter((x) => x.source === 'default')) expect(r.value).toBe(DEFAULTS[r.key]);
  });

  test('when it is read, then each value lies in a plausible range', () => {
    const v = Object.fromEntries(constantsFile().map((r) => [r.key, r.value]));
    for (const k of ['rrr_base', 'rrr_city_bonus', 'rrr_focus', 'rrr_focus_city_bonus', 'market_tax_premium', 'market_tax_standard', 'order_setup_fee']) {
      expect(v[k]).toBeGreaterThan(0);
      expect(v[k]).toBeLessThan(1);
    }
    expect(v.station_fee_factor).toBeGreaterThan(0);
    expect(v.station_usage_fee_default).toBeGreaterThan(0);
    expect(Number.isInteger(v.low_volume_threshold)).toBe(true);
    expect(v.low_volume_threshold).toBeGreaterThan(0);
  });
});

describe('given importer/city-bonuses.json', () => {
  test('when it is read, then its keys are the 7 crafting cities and each value is a non-empty array of non-empty strings', () => {
    const file = cityBonusesFile();
    expect(Object.keys(file).sort()).toEqual([...CITIES].sort());
    for (const cats of Object.values(file)) {
      expect(Array.isArray(cats)).toBe(true);
      expect(cats.length).toBeGreaterThan(0);
      for (const c of cats) {
        expect(typeof c).toBe('string');
        expect(c.length).toBeGreaterThan(0);
      }
    }
  });
});

describe('given a fresh migrated database, when make import runs', () => {
  test('it exits 0 and game_constants holds the 10 keys and one city_bonus row per pair; the count matches the files', async () => {
    await emptyDb(sql);
    const run = await makeImport(url);
    expect(run.code).toBe(0);
    const rows = await constantRows(sql);
    const byKey = new Map(rows.map((r) => [r.key, r]));
    for (const k of KEYS) {
      expect(byKey.has(k)).toBe(true);
      expect(byKey.get(k)!.source).toBeTruthy();
    }
    const bonus = byKey.get('rrr_city_bonus')!;
    for (const [city, cat] of cityBonusPairs()) {
      const row = byKey.get(`city_bonus:${city}:${cat}`);
      expect(row).toBeDefined();
      expect(row!.value).toBe(1);
      expect(row!.effective_from).toBe(bonus.effective_from);
      expect(row!.source).toBe(bonus.source);
    }
    expect(rows.length).toBe(constantsFile().length + cityBonusPairs().length);
  }, minutes(2));

  test('when the importer runs again on the same dumps, then game_constants is unchanged', async () => {
    await emptyDb(sql);
    expect((await makeImport(url)).code).toBe(0);
    const before = await tableContents(sql, 'game_constants');
    expect(before.length).toBeGreaterThan(0);
    expect((await makeImport(url)).code).toBe(0);
    expect(await tableContents(sql, 'game_constants')).toEqual(before);
  }, minutes(3));
});

describe('given a database whose items has rows and whose game_constants is empty', () => {
  test('when bun importer/index.ts --if-empty runs, then it skips the import, loads the constants and adds no data_runs row', async () => {
    await emptyDb(sql);
    expect((await makeImport(url)).code).toBe(0);
    await emptyGameConstants(sql);
    const runsBefore = await dataRunCount(sql);
    const run = await importIfEmpty(url);
    expect(run.code).toBe(0);
    expect(run.stdout).toContain('items already imported: import skipped');
    const keys = (await constantRows(sql)).map((r) => r.key);
    for (const k of KEYS) expect(keys).toContain(k);
    for (const [city, cat] of cityBonusPairs()) expect(keys).toContain(`city_bonus:${city}:${cat}`);
    expect(await dataRunCount(sql)).toBe(runsBefore);
  }, minutes(2));
});

describe('given a fresh database imported with make import, when GET /en/about is requested', () => {
  test('then the page shows Game constants: <latest effective_from of the file>', async () => {
    await emptyDb(sql);
    expect((await makeImport(url)).code).toBe(0);
    const latest = constantsFile().map((r) => r.effective_from).sort().at(-1)!;
    expect(await aboutText()).toContain(`Game constants: ${latest}`);
  }, minutes(2));
});

describe('docs', () => {
  test('docs/game-constants.md names each key, the city_bonus key form and the item value rule', () => {
    const text = doc('docs/game-constants.md').text();
    for (const k of KEYS) expect(text).toContain(k);
    expect(text).toContain('city_bonus:<locationId>:<category>');
    expect(text).toContain('items.stats.itemvalue');
    expect(text).toContain('station_fee_unknown');
  });

  test('docs/dumps.md has a row for @itemvalue', () => {
    const row = doc('docs/dumps.md').text().split('\n').find((l) => l.includes('@itemvalue'));
    expect(row).toBeDefined();
    expect(row!.trim().startsWith('|')).toBe(true);
  });
});
