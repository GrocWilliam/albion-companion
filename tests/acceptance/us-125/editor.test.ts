// #125: the Armory editor GET /<lang>/builds/new, server-rendered from the query string.
// Runs against EDITOR_URL (imported fixture) and NODB_URL (the app with an unreachable database).
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { makeImport } from '../support/importer.ts';
import { clearSnapshots, hoursAgo, seedSnapshot } from '../support/prices.ts';
import {
  SLOT_NAMES,
  costItems,
  costText,
  countOf,
  displayName,
  errorPanelShown,
  fmt,
  frenchOf,
  hasParam,
  htmlLang,
  itemFacts,
  itemOfResult,
  itemPowerText,
  numbersIn,
  offhandNote,
  openEditor,
  pageText,
  paramOf,
  partialShown,
  qualitySelections,
  resultFor,
  searchEmptyShown,
  searchResults,
  searchShown,
  slotDisabled,
  slotHref,
  slotShown,
  slotText,
  statRows,
  catalog,
} from '../support/build-editor.ts';

const url = process.env.DATABASE_URL ?? '';
let sql: Sql;
const app = () => {
  const base = process.env.EDITOR_URL;
  if (!base) throw new Error('EDITOR_URL is not set: the app did not start (see run.sh output)');
  return base;
};

beforeAll(async () => {
  if (!url) throw new Error('DATABASE_URL is not set: run.sh could not start the test database');
  sql = connect(url);
  const r = await makeImport(url);
  if (r.code !== 0) throw new Error('import failed: ' + r.stderr);
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});
beforeEach(async () => {
  await clearSnapshots(sql);
});

describe('empty editor', () => {
  test('GET /en/builds/new is 200, all 10 slots shown empty, no search results', async () => {
    const page = await openEditor(app(), 'en');
    expect(page.status).toBe(200);
    for (const slot of SLOT_NAMES) {
      expect(slotShown(page, slot), slot).toBe(true);
      // Each slot is a link that opens its search.
      expect(paramOf(slotHref(page, slot) ?? '', 'pick'), slot).toBe(slot);
    }
    expect(countOf(page, 'build-quality-select')).toBe(0);
    expect(searchResults(page)).toEqual([]);
  });
});

describe('slot search', () => {
  test('?pick=head lists only head items, including T4_HEAD_LEATHER_SET1', async () => {
    const page = await openEditor(app(), 'en', 'pick=head');
    expect(page.status).toBe(200);
    expect(searchShown(page)).toBe(true);
    const ids = searchResults(page).map((r) => itemOfResult(r.href, 'head'));
    expect(ids).toContain('T4_HEAD_LEATHER_SET1');
    for (const id of ids) expect((await itemFacts(sql, id ?? ''))?.slot, String(id)).toBe('head');
  });

  test('?pick=head&ptier=5 lists only tier-5 head items', async () => {
    const page = await openEditor(app(), 'en', 'pick=head&ptier=5');
    const ids = searchResults(page).map((r) => itemOfResult(r.href, 'head'));
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      const f = await itemFacts(sql, id ?? '');
      expect(f?.slot, String(id)).toBe('head');
      expect(f?.tier, String(id)).toBe(5);
    }
  });

  test('?pick=head&pq=zzzz shows an empty state and no result', async () => {
    const page = await openEditor(app(), 'en', 'pick=head&pq=zzzz');
    expect(page.status).toBe(200);
    expect(searchResults(page)).toEqual([]);
    expect(searchEmptyShown(page)).toBe(true);
  });

  test('the T4_HEAD_LEATHER_SET1 result links to head=T4_HEAD_LEATHER_SET1:1 without pick/pq/ptier/pench', async () => {
    const page = await openEditor(app(), 'en', 'pick=head');
    const r = resultFor(page, 'head', 'T4_HEAD_LEATHER_SET1');
    expect(r).toBeDefined();
    expect(paramOf(r!.href!, 'head')).toBe('T4_HEAD_LEATHER_SET1:1');
    for (const k of ['pick', 'pq', 'ptier', 'pench']) expect(hasParam(r!.href!, k), k).toBe(false);
  });

  test('with pq, ptier and pench set, a result link also drops them', async () => {
    const word = (await displayName(sql, 'T4_HEAD_LEATHER_SET1', 'en')).split(' ').pop()!;
    const page = await openEditor(app(), 'en', `pick=head&pq=${encodeURIComponent(word)}&ptier=4&pench=0`);
    const r = resultFor(page, 'head', 'T4_HEAD_LEATHER_SET1');
    expect(r).toBeDefined();
    for (const k of ['pick', 'pq', 'ptier', 'pench']) expect(hasParam(r!.href!, k), k).toBe(false);
  });

  test('?pick=mainhand&offhand=T4_OFF_SHIELD:1: the T4_2H_CLAYMORE result has no offhand parameter', async () => {
    const page = await openEditor(app(), 'en', 'pick=mainhand&offhand=T4_OFF_SHIELD:1');
    const claymore = resultFor(page, 'mainhand', 'T4_2H_CLAYMORE');
    expect(claymore).toBeDefined();
    expect(paramOf(claymore!.href!, 'mainhand')).toBe('T4_2H_CLAYMORE:1');
    expect(hasParam(claymore!.href!, 'offhand')).toBe(false);
    // A one-handed main hand keeps the off hand.
    const sword = resultFor(page, 'mainhand', 'T4_MAIN_SWORD');
    expect(sword).toBeDefined();
    expect(paramOf(sword!.href!, 'offhand')).toBe('T4_OFF_SHIELD:1');
  });
});

describe('filled slots and sheet', () => {
  test('mainhand=T4_MAIN_SWORD:2&head=T4_HEAD_LEATHER_SET1:3: names, item power 730, stat rows, base-quality note', async () => {
    const page = await openEditor(app(), 'en', 'mainhand=T4_MAIN_SWORD:2&head=T4_HEAD_LEATHER_SET1:3');
    expect(page.status).toBe(200);
    expect(slotText(page, 'mainhand')).toContain(await displayName(sql, 'T4_MAIN_SWORD', 'en'));
    expect(slotText(page, 'head')).toContain(await displayName(sql, 'T4_HEAD_LEATHER_SET1', 'en'));
    expect(numbersIn(itemPowerText(page))).toContain(fmt('en', 730));
    expect(statRows(page).length).toBeGreaterThan(0);
    expect(pageText(page)).toContain('Stats at base quality');
    expect(qualitySelections(page).sort()).toEqual(['2', '3']);
  });

  test('a two-handed main hand: the off hand is empty and disabled with the note', async () => {
    const page = await openEditor(app(), 'en', 'mainhand=T4_2H_CLAYMORE&offhand=T4_OFF_SHIELD:1');
    expect(page.status).toBe(200);
    expect(slotText(page, 'mainhand')).toContain(await displayName(sql, 'T4_2H_CLAYMORE', 'en'));
    expect(slotText(page, 'offhand')).not.toContain(await displayName(sql, 'T4_OFF_SHIELD', 'en'));
    expect(slotDisabled(page, 'offhand')).toBe(true);
    expect(offhandNote(page)).toContain('Disabled: two-handed weapon equipped');
    // Only the main hand is filled (quality defaults to 1).
    expect(qualitySelections(page)).toEqual(['1']);
  });

  test('invalid parameters are dropped one by one: wrong slot, unknown item, invalid quality', async () => {
    const page = await openEditor(app(), 'en', 'armor=T4_HEAD_LEATHER_SET1:1&head=T9_NOPE:1&mainhand=T4_MAIN_SWORD:9');
    expect(page.status).toBe(200);
    const headName = await displayName(sql, 'T4_HEAD_LEATHER_SET1', 'en');
    expect(slotText(page, 'armor')).not.toContain(headName);
    expect(slotText(page, 'head')).not.toContain(headName);
    expect(slotText(page, 'head')).not.toContain('T9_NOPE');
    expect(slotText(page, 'mainhand')).toContain(await displayName(sql, 'T4_MAIN_SWORD', 'en'));
    expect(qualitySelections(page)).toEqual(['1']);
  });
});

describe('cost in a city', () => {
  const seedSword = () =>
    seedSnapshot(sql, {
      itemId: 'T4_MAIN_SWORD',
      city: 'Caerleon',
      quality: 1,
      server: 'europe',
      sell: 12000,
      sellDate: hoursAgo(1),
      fetchedAt: hoursAgo(1),
    });
  const QUERY = 'mainhand=T4_MAIN_SWORD:1&bag=T4_BAG:1';

  test('sword priced 12000 in Caerleon, bag unpriced: cost 12,000, partial, bag excluded', async () => {
    await seedSword();
    const page = await openEditor(app(), 'en', QUERY);
    expect(page.status).toBe(200);
    expect(numbersIn(costText(page))).toContain(fmt('en', 12000));
    expect(partialShown(page)).toBe(true);
    const bagName = await displayName(sql, 'T4_BAG', 'en');
    const swordName = await displayName(sql, 'T4_MAIN_SWORD', 'en');
    const items = costItems(page);
    expect(items.find((i) => i.text.includes(bagName))?.excluded).toBe(true);
    expect(items.find((i) => i.text.includes(swordName))?.excluded).toBe(false);
  });

  test('&city=Martlock with no Martlock prices: both items are excluded', async () => {
    await seedSword();
    const page = await openEditor(app(), 'en', QUERY + '&city=Martlock');
    expect(page.status).toBe(200);
    const items = costItems(page);
    for (const id of ['T4_MAIN_SWORD', 'T4_BAG']) {
      const name = await displayName(sql, id, 'en');
      expect(items.find((i) => i.text.includes(name))?.excluded, id).toBe(true);
    }
  });
});

describe('French', () => {
  test('GET /fr/builds/new?mainhand=T4_MAIN_SWORD:1 shows French texts', async () => {
    const page = await openEditor(app(), 'fr', 'mainhand=T4_MAIN_SWORD:1');
    expect(page.status).toBe(200);
    expect(htmlLang(page)).toBe('fr');
    const note = frenchOf('Stats at base quality');
    expect(note).not.toBeNull();
    expect(note).not.toBe('Stats at base quality');
    expect(pageText(page)).toContain(note!);
    expect(pageText(page)).not.toContain('Stats at base quality');
    expect(slotText(page, 'mainhand')).toContain(await displayName(sql, 'T4_MAIN_SWORD', 'fr'));
    const frStats = Object.entries(catalog('fr'))
      .filter(([k]) => k.startsWith('builds_stat_'))
      .map(([, v]) => v);
    const rows = statRows(page);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(frStats.some((label) => r.includes(label)), r).toBe(true);
  });
});

describe('database error', () => {
  test('with no database, GET /en/builds/new is 200 with the crimson builds-error panel', async () => {
    const base = process.env.NODB_URL;
    if (!base) throw new Error('NODB_URL is not set: the app without database did not start');
    const page = await openEditor(base, 'en');
    expect(page.status).toBe(200);
    expect(errorPanelShown(page)).toBe(true);
  });
});
