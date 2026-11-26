// #127: /<lang>/builds/compare over HTTP. Runs against COMPARE_URL (imported fixture) and NODB_URL (no database).
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { makeImport } from '../support/importer.ts';
import { getSheet, labels } from '../support/build-sheet.ts';
import { catalog, frenchOf, norm } from '../support/build-editor.ts';
import {
  columns,
  compareErrorShown,
  dbErrorShown,
  errorText,
  openCompare,
  referenceColumns,
  rowLabelled,
  rows,
  saveNamed,
  slugsOfColumns,
} from '../support/build-compare.ts';

const url = process.env.DATABASE_URL ?? '';
let sql: Sql;
const app = () => {
  const base = process.env.COMPARE_URL;
  if (!base) throw new Error('COMPARE_URL is not set: the app did not start (see run.sh output)');
  return base;
};
const nodb = () => {
  const base = process.env.NODB_URL;
  if (!base) throw new Error('NODB_URL is not set: the app did not start (see run.sh output)');
  return base;
};

let a = '';
let b = '';
let c = '';
let d = '';
let e = '';
const q = (ids: string[], ref?: string) => `ids=${ids.join(',')}${ref ? `&ref=${ref}` : ''}`;
const noSign = (s: string | null) => !/[+\-−]/.test(s ?? '');
const stripSpaces = (s: string) => s.replace(/[\s  ]+/g, '');

beforeAll(async () => {
  if (!url) throw new Error('DATABASE_URL is not set: run.sh could not start the test database');
  sql = connect(url);
  const r = await makeImport(url);
  if (r.code !== 0) throw new Error('import failed: ' + r.stderr);
  const sword = (id: string) => ({ mainhand: { itemId: id, quality: 1 } });
  a = await saveNamed(app(), 'Build A', sword('T4_MAIN_SWORD'));
  b = await saveNamed(app(), 'Build B', sword('T5_MAIN_SWORD'));
  c = await saveNamed(app(), 'Build C', {
    ...sword('T4_MAIN_SWORD'),
    head: { itemId: 'T4_HEAD_LEATHER_SET1', quality: 1 },
  });
  d = await saveNamed(app(), 'Build D', sword('T6_2H_CLAYMORE'));
  e = await saveNamed(app(), 'Build E', sword('T4_MAIN_SWORD'));
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});

describe('four builds against a', () => {
  test('GET /en/builds/compare?ids=a,b,c,d&ref=a is 200 with 4 columns in that order, a marked Reference and linked', async () => {
    const p = await openCompare(app(), 'en', q([a, b, c, d], a));
    expect(p.status).toBe(200);
    const cols = columns(p);
    expect(cols.length).toBe(4);
    expect(slugsOfColumns(p)).toEqual([a, b, c, d]);
    for (const [i, name] of ['Build A', 'Build B', 'Build C', 'Build D'].entries()) {
      expect(cols[i].text).toContain(name);
      expect(cols[i].href).toBe(`/en/builds/${[a, b, c, d][i]}`);
    }
    expect(referenceColumns(p, 'Reference')).toEqual([0]);
  });

  test('the first row is item power: 700, 800, 700 and 900', async () => {
    const p = await openCompare(app(), 'en', q([a, b, c, d], a));
    const row = rows(p)[0];
    expect(row.cells.length).toBe(4);
    for (const [i, v] of [700, 800, 700, 900].entries()) expect(row.cells[i].text).toContain(String(v));
  });

  test('item power diffs: b +100 and +14.3%, c 0 and 0.0%, d +200 and +28.6%, a none', async () => {
    const p = await openCompare(app(), 'en', q([a, b, c, d], a));
    const [ca, cb, cc, cd] = rows(p)[0].cells;
    expect(ca.diff).toBeNull();
    expect(norm(cb.diff ?? '')).toMatch(/\+\s*100\b/);
    expect(norm(cb.diff ?? '')).toMatch(/\+\s*14\.3\s*%/);
    expect(norm(cc.diff ?? '')).toMatch(/\b0\b/);
    expect(norm(cc.diff ?? '')).toMatch(/\b0\.0\s*%/);
    expect(noSign(cc.diff)).toBe(true);
    expect(norm(cd.diff ?? '')).toMatch(/\+\s*200\b/);
    expect(norm(cd.diff ?? '')).toMatch(/\+\s*28\.6\s*%/);
  });

  test('only d\'s item power cell is marked best', async () => {
    const p = await openCompare(app(), 'en', q([a, b, c, d], a));
    expect(rows(p)[0].cells.map((x) => x.best)).toEqual([false, false, false, true]);
  });
});

describe('stat rows', () => {
  test('every stat row has a diff on each of b, c, d that has the stat (and a none), and one best cell at least', async () => {
    const p = await openCompare(app(), 'en', q([a, b, c, d], a));
    const sheets = await Promise.all([a, b, c, d].map(async (s) => (await getSheet(app(), s)).body.stats as any[]));
    const { statLabel } = await labels();
    const keys = [...new Set(sheets.flat().map((s) => s.key as string))].filter((k) => k !== 'itempower');
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      const row = rowLabelled(p, statLabel(key, 'en'));
      expect(row, `no row for ${key}`).toBeDefined();
      expect(row!.cells[0].diff).toBeNull();
      const refHas = sheets[0].some((s) => s.key === key);
      for (const i of [1, 2, 3]) {
        const has = sheets[i].some((s) => s.key === key);
        if (has && refHas) expect(row!.cells[i].diff, `${key} column ${i}`).not.toBeNull();
      }
      expect(row!.cells.some((x) => x.best), `best of ${key}`).toBe(true);
    }
  });

  test('a lower-is-better row (weight) where a and b differ marks the lower value best', async () => {
    const p = await openCompare(app(), 'en', q([a, b], a));
    const weights = await Promise.all(
      [a, b].map(async (s) => ((await getSheet(app(), s)).body.stats as any[]).find((x) => x.key === 'weight')?.value),
    );
    expect(typeof weights[0]).toBe('number');
    expect(typeof weights[1]).toBe('number');
    expect(weights[0]).not.toBe(weights[1]);
    const row = rowLabelled(p, catalog('en').builds_stat_weight);
    expect(row).toBeDefined();
    const lowerIdx = weights[0] < weights[1] ? 0 : 1;
    expect(row!.cells.map((x) => x.best)).toEqual([lowerIdx === 0, lowerIdx === 1]);
  });
});

describe('the reference', () => {
  test('?ids=a,b with no ref makes a the reference', async () => {
    const p = await openCompare(app(), 'en', q([a, b]));
    expect(p.status).toBe(200);
    expect(referenceColumns(p, 'Reference')).toEqual([0]);
    expect(rows(p)[0].cells[0].diff).toBeNull();
  });

  test('?ids=a,b&ref=b makes b the reference and a shows -100 and -12.5% on item power', async () => {
    const p = await openCompare(app(), 'en', q([a, b], b));
    expect(referenceColumns(p, 'Reference')).toEqual([1]);
    const [ca, cb] = rows(p)[0].cells;
    expect(cb.diff).toBeNull();
    expect(norm(ca.diff ?? '')).toMatch(/[-−]\s*100\b/);
    expect(norm(ca.diff ?? '')).toMatch(/[-−]\s*12\.5\s*%/);
  });

  test('a ref that is not in ids falls back to the first', async () => {
    const p = await openCompare(app(), 'en', q([a, b], e));
    expect(p.status).toBe(200);
    expect(referenceColumns(p, 'Reference')).toEqual([0]);
  });
});

describe('errors', () => {
  const count = 'Compare 2 to 4 builds.';
  test('?ids=a (one id) answers 200 with "Compare 2 to 4 builds."', async () => {
    const p = await openCompare(app(), 'en', q([a]));
    expect(p.status).toBe(200);
    expect(errorText(p)).toBe(count);
    expect(columns(p).length).toBe(0);
  });
  test('five ids answer 200 with "Compare 2 to 4 builds."', async () => {
    const p = await openCompare(app(), 'en', q([a, b, c, d, e]));
    expect(p.status).toBe(200);
    expect(errorText(p)).toBe(count);
  });
  test('no ids answers 200 with the compare-empty state', async () => {
    const p = await openCompare(app(), 'en');
    expect(p.status).toBe(200);
    expect(errorText(p)).toBeNull();
    expect(p.html).toContain('data-testid="compare-empty"');
    expect(p.html).toContain('Pick 2 to 4 saved builds to compare.');
  });
  test('a malformed id answers 200 with "Compare 2 to 4 builds."', async () => {
    const p = await openCompare(app(), 'en', q([a, 'bad']));
    expect(p.status).toBe(200);
    expect(errorText(p)).toBe(count);
  });
  test('an unknown slug (?ids=a,Zz9Zz9Zz) answers 200 with "Build not found."', async () => {
    const p = await openCompare(app(), 'en', q([a, 'Zz9Zz9Zz']));
    expect(p.status).toBe(200);
    expect(errorText(p)).toBe('Build not found.');
    expect(columns(p).length).toBe(0);
  });
  test('the error texts are the builds_compare_count and builds_compare_not_found messages', () => {
    expect(catalog('en').builds_compare_count).toBe(count);
    expect(catalog('en').builds_compare_not_found).toBe('Build not found.');
    expect(catalog('fr').builds_compare_count).toBeTruthy();
    expect(catalog('fr').builds_compare_not_found).toBeTruthy();
  });
  test('a database error shows builds-error with status 200, not compare-error', async () => {
    const p = await openCompare(nodb(), 'en', q([a, b]));
    expect(p.status).toBe(200);
    expect(dbErrorShown(p)).toBe(true);
    expect(compareErrorShown(p)).toBe(false);
  });
});

describe('French', () => {
  test('GET /fr/builds/compare?ids=a,b&ref=a has French texts and the French relative format +14,3 %', async () => {
    const p = await openCompare(app(), 'fr', q([a, b], a));
    expect(p.status).toBe(200);
    expect(slugsOfColumns(p)).toEqual([a, b]);
    expect(columns(p)[0].href).toBe(`/fr/builds/${a}`);
    const marker = frenchOf('Reference');
    expect(marker, 'a builds_* message "Reference" with a French text').not.toBeNull();
    expect(referenceColumns(p, marker!)).toEqual([0]);
    const diff = rows(p)[0].cells[1].diff ?? '';
    const pct = new Intl.NumberFormat('fr', { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'always' }).format(14.3);
    expect(stripSpaces(diff)).toContain(stripSpaces(`${pct} %`));
    expect(stripSpaces(diff)).toContain('+100');
  });
  test('the French error is the French message, not the English one', async () => {
    const p = await openCompare(app(), 'fr', q([a]));
    expect(p.status).toBe(200);
    expect(errorText(p)).toBe(catalog('fr').builds_compare_count);
    expect(errorText(p)).not.toBe('Compare 2 to 4 builds.');
  });
});
