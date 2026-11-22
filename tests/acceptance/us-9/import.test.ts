// #9 criteria on the importer CLI (`make import`) and what it loads into the database.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { connect, type Sql } from '../support/db.ts';
import { cityBonusPairs, constantsFile } from '../support/game-constants.ts';
import { fixtureDumps, formattedWithoutFrench, normalizeSearch } from '../support/dumps.ts';
import {
  ALL_TABLES,
  dataRuns,
  emptyDb,
  importedSummary,
  itemRow,
  linesOf,
  locationRows,
  makeImport,
  recipeCount,
  removeDir,
  rowCounts,
  tableContents,
  tempDumpsDir,
  writeInDumpsDir,
} from '../support/importer.ts';

const url = process.env.DATABASE_URL ?? '';
let sql: Sql;
const tempDirs: string[] = [];

beforeAll(() => {
  if (!url) throw new Error('DATABASE_URL is not set: run.sh could not start the test database');
  sql = connect(url);
});
afterAll(async () => {
  await sql?.end({ timeout: 5 });
  tempDirs.forEach(removeDir);
});
beforeEach(async () => {
  await emptyDb(sql);
});

const minutes = (n: number) => n * 60_000;
const newDumpsDir = () => {
  const dir = tempDumpsDir();
  tempDirs.push(dir);
  return dir;
};

describe('given a migrated empty db, when make import runs with no DUMPS_DIR', () => {
  test('it exits 0, prints the summary line and fills the tables', async () => {
    const run = await makeImport(url);
    expect(run.code).toBe(0);
    const summary = importedSummary(run.stdout);
    expect(summary).not.toBeNull();
    const { items: n, recipes: m } = summary!;
    expect(n).toBeGreaterThan(0);
    expect(m).toBeGreaterThan(0);
    expect(summary!.unresolved).toBe(0);

    const counts = await rowCounts(sql);
    expect(counts.items).toBe(n);
    expect(counts.recipes).toBe(m);
    expect(counts.locations).toBe(8);
    expect(counts.game_constants).toBe(constantsFile().length + cityBonusPairs().length);
    expect(counts.data_runs).toBe(1);

    const runs = await dataRuns(sql);
    expect(runs[0].kind).toBe('import');
    expect(runs[0].stats).toEqual({ items: n, recipes: m, unresolved: 0 });
    expect(runs[0].finished_at).toBeInstanceOf(Date);
  }, minutes(2));
});

describe('given the imported fixture', () => {
  beforeEach(async () => {
    expect((await makeImport(url)).code).toBe(0);
  }, minutes(2));

  test('T4_BAG has tier 4, enchantment 0, English and French names and the normalized French search name', async () => {
    const bag = await itemRow(sql, 'T4_BAG');
    expect(bag).toBeDefined();
    expect(bag!.tier).toBe(4);
    expect(bag!.enchantment).toBe(0);
    expect(bag!.names.en).toContain('Bag');
    expect(bag!.names.fr).toContain('Sac');
    expect(bag!.search_names.fr).toBe(await normalizeSearch(bag!.names.fr));
    expect(bag!.search_names.fr).toBe(bag!.search_names.fr.toLowerCase());
    expect(bag!.search_names.fr).not.toMatch(/\p{M}|[àâäéèêëîïôöùûüç]/u);
  });

  test('T5_MAIN_SWORD@2 has enchantment 2 and at least one recipe', async () => {
    const sword = await itemRow(sql, 'T5_MAIN_SWORD@2');
    expect(sword).toBeDefined();
    expect(sword!.enchantment).toBe(2);
    expect(await recipeCount(sql, 'T5_MAIN_SWORD@2')).toBeGreaterThanOrEqual(1);
  });

  test('locations hold the 7 crafting cities and the Black Market with its French name', async () => {
    const rows = await locationRows(sql);
    const byId = new Map(rows.map((r) => [r.location_id, r]));
    const cities = ['Bridgewatch', 'Caerleon', 'Fort Sterling', 'Lymhurst', 'Martlock', 'Thetford', 'Brecilien'];
    expect([...byId.keys()].sort()).toEqual([...cities, 'Black Market'].sort());
    for (const c of cities) {
      expect(byId.get(c)!.is_crafting_city).toBe(true);
      expect(byId.get(c)!.names).toEqual({ en: c, fr: c });
    }
    expect(byId.get('Black Market')!.is_crafting_city).toBe(false);
    expect(byId.get('Black Market')!.names).toEqual({ en: 'Black Market', fr: 'Marché noir' });
  });
});

describe('given an imported db, when the importer runs a second time on the same dumps', () => {
  test('items, recipes, locations and game_constants are unchanged and data_runs has 2 rows', async () => {
    expect((await makeImport(url)).code).toBe(0);
    const tables = ['items', 'recipes', 'locations', 'game_constants'] as const;
    const before = await rowCounts(sql);
    const contents = await Promise.all(tables.map((t) => tableContents(sql, t)));

    const second = await makeImport(url);
    expect(second.code).toBe(0);
    expect(importedSummary(second.stdout)).not.toBeNull();

    const after = await rowCounts(sql);
    for (const t of tables) expect(after[t]).toBe(before[t]);
    for (const [i, t] of tables.entries()) expect(await tableContents(sql, t)).toEqual(contents[i]);
    expect(after.data_runs).toBe(2);
    expect((await dataRuns(sql)).map((r) => r.kind)).toEqual(['import', 'import']);
  }, minutes(3));
});

describe('given dumps that cannot be read, when the importer runs', () => {
  async function expectRefused(dir: string) {
    // Something already in the db, to see that nothing is touched.
    expect((await makeImport(url)).code).toBe(0);
    const before = await rowCounts(sql);
    const contents = await tableContents(sql, 'items');

    const run = await makeImport(url, dir);
    expect(run.code).not.toBe(0); // make turns the importer exit 1 into its own exit 2
    expect(linesOf(run.stderr.replace(/^make: .*$/gm, ''))).toHaveLength(1);
    expect(await rowCounts(sql)).toEqual(before);
    expect(await tableContents(sql, 'items')).toEqual(contents);
  }

  test('DUMPS_DIR=/nonexistent: exit 1, exactly one stderr line, row counts of all tables unchanged', async () => {
    await expectRefused('/nonexistent');
    expect(Object.keys(await rowCounts(sql))).toEqual(ALL_TABLES);
  }, minutes(3));

  test('items.json but no formatted/items.json: exit 1, one stderr line, nothing written', async () => {
    const dir = newDumpsDir();
    const { rmSync } = await import('node:fs');
    rmSync(join(dir, 'formatted'), { recursive: true });
    await expectRefused(dir);
  }, minutes(3));

  test('a formatted/items.json that is not valid JSON: exit 1, one stderr line, nothing written', async () => {
    const dir = newDumpsDir();
    writeInDumpsDir(dir, 'formatted/items.json', '{ this is not json');
    await expectRefused(dir);
  }, minutes(3));

  test('on an empty db, an unreadable dump leaves every table empty', async () => {
    const run = await makeImport(url, '/nonexistent');
    expect(run.code).not.toBe(0); // make exits 2 when the recipe fails
    const counts = await rowCounts(sql);
    for (const t of ALL_TABLES) expect(counts[t]).toBe(0);
  }, minutes(2));
});

describe('given a dumps dir copied from the fixture where one item has no FR-FR name', () => {
  test('its names.fr is null and search_names.fr is its normalized English name', async () => {
    const dir = newDumpsDir();
    const { formatted } = fixtureDumps();
    writeInDumpsDir(dir, 'formatted/items.json', JSON.stringify(formattedWithoutFrench(formatted, 'T4_BAG')));

    const run = await makeImport(url, dir);
    expect(run.code).toBe(0);
    const bag = await itemRow(sql, 'T4_BAG');
    expect(bag).toBeDefined();
    expect(bag!.names.fr).toBeNull();
    expect(bag!.names.en).toContain('Bag');
    expect(bag!.search_names.fr).toBe(await normalizeSearch(bag!.names.en));
  }, minutes(2));
});
