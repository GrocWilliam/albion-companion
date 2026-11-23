// #126: save a build from the editor (?/save), then open it by its slug. Runs against SAVE_URL (imported fixture)
// and NODB_URL (the app with an unreachable database).
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { makeImport } from '../support/importer.ts';
import { clearWatchlist, watchlistRows } from '../support/watchlist.ts';
import { openBuild, saveBuild } from '../support/builds-api.ts';
import { getSheet } from '../support/build-sheet.ts';
import {
  displayName,
  errorPanelShown,
  fmt,
  itemPowerText,
  numbersIn,
  openEditor,
  pageText,
  paramOf,
  slotText,
  statRows,
  textOf,
} from '../support/build-editor.ts';
import {
  asPage,
  editLinkHref,
  invalidBodyTexts,
  openSaved,
  postSave,
  rateLimitTexts,
  saveErrorText,
  saveFormShown,
  serverOfBuild,
  shareLinkText,
  showsErrorPage,
  slugOf,
} from '../support/build-save.ts';

const url = process.env.DATABASE_URL ?? '';
let sql: Sql;
const app = () => {
  const base = process.env.SAVE_URL;
  if (!base) throw new Error('SAVE_URL is not set: the app did not start (see run.sh output)');
  return base;
};
const QUERY = 'mainhand=T4_MAIN_SWORD:2&head=T4_HEAD_LEATHER_SET1:3';
const SLOTS = {
  mainhand: { itemId: 'T4_MAIN_SWORD', quality: 2 },
  head: { itemId: 'T4_HEAD_LEATHER_SET1', quality: 3 },
};
const pathOf = (loc: string | null) => (loc === null ? null : loc.replace(/^https?:\/\/[^/]+/, ''));

let slug = '';

beforeAll(async () => {
  if (!url) throw new Error('DATABASE_URL is not set: run.sh could not start the test database');
  sql = connect(url);
  const r = await makeImport(url);
  if (r.code !== 0) throw new Error('import failed: ' + r.stderr);
  await clearWatchlist(sql);
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});

describe('saving', () => {
  test('POST /en/builds/new?/save with name=Duelist redirects 303 to /en/builds/<slug>?saved=1', async () => {
    const r = await postSave(app(), { query: QUERY, name: 'Duelist' });
    expect(r.status).toBe(303);
    const s = slugOf(pathOf(r.location));
    expect(s, `location: ${r.location}`).not.toBeNull();
    slug = s!;
  });

  test('GET /api/builds/<slug> returns the slots and the name Duelist', async () => {
    const r = await openBuild(app(), slug);
    expect(r.status).toBe(200);
    expect(r.body.name).toBe('Duelist');
    expect(r.body.slots).toEqual(SLOTS);
  });

  test('the items of the build have watchlist rows with priority normal', async () => {
    for (const id of ['T4_MAIN_SWORD', 'T4_HEAD_LEATHER_SET1']) {
      const rows = await watchlistRows(sql, id);
      expect(rows.length, id).toBeGreaterThan(0);
      for (const r of rows) expect(r.priority).toBe('normal');
    }
  });

  test('with cookie server=east the saved build has server east', async () => {
    const r = await postSave(app(), { query: QUERY, name: 'Eastern', cookie: 'server=east' });
    expect(r.status).toBe(303);
    const s = slugOf(pathOf(r.location));
    expect(s).not.toBeNull();
    expect(await serverOfBuild(sql, s!)).toBe('east');
    expect((await openBuild(app(), s!)).body.server).toBe('east');
  });

  test('an empty name answers 400 with the translated invalid-body message and the slots still filled', async () => {
    const r = await postSave(app(), { query: QUERY, name: '' });
    expect(r.status).toBe(400);
    const page = asPage(r);
    const shown = saveErrorText(page);
    expect(shown).not.toBeNull();
    expect(invalidBodyTexts('en').length).toBeGreaterThan(0);
    expect(invalidBodyTexts('en').some((t) => shown!.includes(t))).toBe(true);
    expect(slotText(page, 'mainhand')).toContain(await displayName(sql, 'T4_MAIN_SWORD', 'en'));
    expect(slotText(page, 'head')).toContain(await displayName(sql, 'T4_HEAD_LEATHER_SET1', 'en'));
  });

  test('the editor shows the Save and share form', async () => {
    const page = await openEditor(app(), 'en', QUERY);
    expect(saveFormShown(page)).toBe(true);
  });

  test('after 30 saves from one client within 60 s (form and API), the next save answers 429 with the rate-limit message', async () => {
    const client = '127.0.0.3';
    for (let i = 0; i < 15; i++) {
      const r = await saveBuild(app(), { name: `A${i}`, server: 'europe', slots: SLOTS }, client);
      expect(r.status).toBe(201);
    }
    for (let i = 0; i < 15; i++) {
      const r = await postSave(app(), { query: QUERY, name: `F${i}`, client });
      expect(r.status).toBe(303);
    }
    const r = await postSave(app(), { query: QUERY, name: 'One too many', client });
    expect(r.status).toBe(429);
    const shown = saveErrorText(asPage(r));
    expect(shown).not.toBeNull();
    expect(rateLimitTexts('en').length).toBeGreaterThan(0);
    expect(rateLimitTexts('en').some((t) => shown!.includes(t))).toBe(true);
  });
});

describe('the saved build page', () => {
  test('GET /en/builds/<slug>: 200, name, item names with qualities, item power 730, stat rows of the sheet API, share link', async () => {
    const page = await openSaved(app(), 'en', slug);
    expect(page.status).toBe(200);
    expect(pageText(page)).toContain('Duelist');
    const sword = await displayName(sql, 'T4_MAIN_SWORD', 'en');
    const head = await displayName(sql, 'T4_HEAD_LEATHER_SET1', 'en');
    expect(slotText(page, 'mainhand')).toContain(sword);
    expect(numbersIn(slotText(page, 'mainhand'))).toContain('2');
    expect(slotText(page, 'head')).toContain(head);
    expect(numbersIn(slotText(page, 'head'))).toContain('3');
    expect(numbersIn(itemPowerText(page))).toContain(fmt('en', 730));

    const sheet = (await getSheet(app(), slug)).body;
    const rows = statRows(page);
    expect(rows.length).toBe(sheet.stats.length);
    for (const s of sheet.stats) {
      const row = rows.find((r) => r.includes(s.label));
      expect(row, `row for ${s.label}`).toBeDefined();
      if (Number.isInteger(s.value)) expect(numbersIn(row!)).toContain(fmt('en', s.value));
    }
    expect(textOf(page, 'build-cost')).not.toBeNull();

    const link = shareLinkText(page);
    expect(link).not.toBeNull();
    expect(link!).toMatch(new RegExp(`^https?://[^/\\s]+/en/builds/${slug}$`));
    expect(new URL(link!).origin).toBe(new URL(app()).origin);
  });

  test('the edit link points to /en/builds/new with name, mainhand and head', async () => {
    const page = await openSaved(app(), 'en', slug);
    const href = editLinkHref(page);
    expect(href).not.toBeNull();
    const u = new URL(href!, 'http://x.test');
    expect(u.pathname).toBe('/en/builds/new');
    expect(paramOf(href!, 'name')).toBe('Duelist');
    expect(paramOf(href!, 'mainhand')).toBe('T4_MAIN_SWORD:2');
    expect(paramOf(href!, 'head')).toBe('T4_HEAD_LEATHER_SET1:3');
  });

  test('an unknown slug answers 404 with the themed error page', async () => {
    const page = await openSaved(app(), 'en', 'Zz9Zz9Zz');
    expect(page.status).toBe(404);
    expect(showsErrorPage(page)).toBe(true);
  });

  test('with no database the saved build page answers 200 with builds-error', async () => {
    const base = process.env.NODB_URL;
    if (!base) throw new Error('NODB_URL is not set: the app without database did not start');
    const page = await openSaved(base, 'en', slug);
    expect(page.status).toBe(200);
    expect(errorPanelShown(page)).toBe(true);
  });
});
