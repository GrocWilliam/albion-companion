// #123: GET /api/builds/<slug>/sheet. Runs against SHEET_URL on the imported fixture.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { makeImport } from '../support/importer.ts';
import { catalog, costItem, getSheet, labels, saveAndGetSlug } from '../support/build-sheet.ts';
import { statsOfBuild } from '../support/build-calc.ts';
import { buildFields } from '../support/build-fields.ts';
import { statsOfItem } from '../support/item-slots.ts';
import { clearSnapshots, hoursAgo, seedSnapshot } from '../support/prices.ts';

const url = process.env.DATABASE_URL ?? '';
let sql: Sql;
const app = () => {
  const base = process.env.SHEET_URL;
  if (!base) throw new Error('SHEET_URL is not set: the app did not start (see run.sh output)');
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

describe('item power', () => {
  test('T4_MAIN_SWORD q1 + T4_HEAD_LEATHER_SET1 q3 gives itemPower 720 and cache-control no-store', async () => {
    const slug = await saveAndGetSlug(app(), 'europe', {
      mainhand: { itemId: 'T4_MAIN_SWORD', quality: 1 },
      head: { itemId: 'T4_HEAD_LEATHER_SET1', quality: 3 },
    });
    const r = await getSheet(app(), slug);
    expect(r.status).toBe(200);
    expect(r.body.itemPower).toBe(720);
    expect(r.headers.get('cache-control')).toBe('no-store');
  });
  test('a two-handed T6_2H_CLAYMORE q1 + T4_HEAD_LEATHER_SET1 q1 gives itemPower 833.33', async () => {
    const slug = await saveAndGetSlug(app(), 'europe', {
      mainhand: { itemId: 'T6_2H_CLAYMORE', quality: 1 },
      head: { itemId: 'T4_HEAD_LEATHER_SET1', quality: 1 },
    });
    expect((await getSheet(app(), slug)).body.itemPower).toBe(833.33);
  });
});

describe('stats and labels', () => {
  const SLOTS = {
    mainhand: { itemId: 'T4_MAIN_SWORD', quality: 1 },
    head: { itemId: 'T4_HEAD_LEATHER_SET1', quality: 1 },
    bag: { itemId: 'T4_BAG', quality: 1 },
  };
  test('stats equal buildStats of the items stats.values, each with a non-empty label', async () => {
    const slug = await saveAndGetSlug(app(), 'europe', SLOTS);
    const r = await getSheet(app(), slug);
    expect(r.status).toBe(200);
    const items = [];
    for (const [slot, s] of Object.entries(SLOTS)) {
      const st = await statsOfItem(sql, s.itemId);
      items.push({ slot, twoHanded: st?.twoHanded === true, values: st?.values ?? {} });
    }
    const expected = await statsOfBuild(items);
    expect(expected.length).toBeGreaterThan(0);
    expect(r.body.stats.map((s: any) => ({ theme: s.theme, key: s.key, value: s.value }))).toEqual(expected);
    for (const s of r.body.stats) expect(typeof s.label === 'string' && s.label.length > 0).toBe(true);
  });
  test('the labels are the English catalog texts by default and the French ones with ?lang=fr', async () => {
    const slug = await saveAndGetSlug(app(), 'europe', SLOTS);
    const en = (await getSheet(app(), slug)).body.stats;
    const fr = (await getSheet(app(), slug, '?lang=fr')).body.stats;
    const cen = catalog('en');
    const cfr = catalog('fr');
    expect(en.length).toBeGreaterThan(0);
    for (const s of en) expect(s.label).toBe(cen[`builds_stat_${s.key}`]);
    for (const s of fr) expect(s.label).toBe(cfr[`builds_stat_${s.key}`]);
    expect(fr.some((s: any) => s.label !== en.find((e: any) => e.key === s.key).label)).toBe(true);
  });
});

describe('label catalogs', () => {
  test('every STAT_FIELDS key and theme has builds_stat_<key> and builds_theme_<theme> in en and fr', async () => {
    const { STAT_FIELDS, THEMES } = await buildFields();
    for (const lang of ['en', 'fr'] as const) {
      const c = catalog(lang);
      for (const k of Object.keys(STAT_FIELDS)) expect(typeof c[`builds_stat_${k}`], `${lang} ${k}`).toBe('string');
      for (const t of THEMES) expect(typeof c[`builds_theme_${t}`], `${lang} ${t}`).toBe('string');
    }
  });
  test("statLabel('not_a_field','en') returns 'not_a_field'", async () => {
    expect((await labels()).statLabel('not_a_field', 'en')).toBe('not_a_field');
  });
  test('statLabel and themeLabel return the catalog text', async () => {
    const { STAT_FIELDS } = await buildFields();
    const key = Object.keys(STAT_FIELDS)[0];
    const { statLabel, themeLabel } = await labels();
    expect(statLabel(key, 'fr')).toBe(catalog('fr')[`builds_stat_${key}`]);
    expect(themeLabel('offence', 'en')).toBe(catalog('en').builds_theme_offence);
  });
});

describe('cost in a city', () => {
  const SLOTS = {
    mainhand: { itemId: 'T4_MAIN_SWORD', quality: 2 },
    bag: { itemId: 'T4_BAG', quality: 1 },
  };
  const sword = (city = 'Caerleon', server = 'europe') =>
    seedSnapshot(sql, {
      itemId: 'T4_MAIN_SWORD',
      city,
      quality: 2,
      server,
      sell: 12000,
      sellDate: hoursAgo(1),
      fetchedAt: hoursAgo(1),
    });
  const bag = (hours: number, city = 'Caerleon') =>
    seedSnapshot(sql, {
      itemId: 'T4_BAG',
      city,
      quality: 1,
      sell: 500,
      sellDate: hoursAgo(hours),
      fetchedAt: hoursAgo(hours),
    });

  test('a missing price: total 12000, partial, sword priced and included, bag null and excluded', async () => {
    await sword();
    const slug = await saveAndGetSlug(app(), 'europe', SLOTS);
    const { status, body } = await getSheet(app(), slug);
    expect(status).toBe(200);
    expect(body.cost.total).toBe(12000);
    expect(body.cost.partial).toBe(true);
    const s = costItem(body, 'T4_MAIN_SWORD');
    expect(s.slot).toBe('mainhand');
    expect(s.price).toBe(12000);
    expect(s.excluded).toBe(false);
    const b = costItem(body, 'T4_BAG');
    expect(b.slot).toBe('bag');
    expect(b.price).toBeNull();
    expect(b.excluded).toBe(true);
  });
  test('a bag priced 10 h ago (STALE_AFTER_HOURS 6) is stale and excluded', async () => {
    await sword();
    await bag(10);
    const slug = await saveAndGetSlug(app(), 'europe', SLOTS);
    const { body } = await getSheet(app(), slug);
    const b = costItem(body, 'T4_BAG');
    expect(b.stale).toBe(true);
    expect(b.excluded).toBe(true);
    expect(body.cost.total).toBe(12000);
    expect(body.cost.partial).toBe(true);
  });
  test('every item priced recently: partial is false and the total is the sum', async () => {
    await sword();
    await bag(1);
    const slug = await saveAndGetSlug(app(), 'europe', SLOTS);
    const { body } = await getSheet(app(), slug);
    expect(body.cost.partial).toBe(false);
    expect(body.cost.total).toBe(12500);
    expect(costItem(body, 'T4_BAG').stale).toBe(false);
  });
  test('?city=Martlock with prices only in Martlock uses them; the default city does not', async () => {
    await sword('Martlock');
    await bag(1, 'Martlock');
    const slug = await saveAndGetSlug(app(), 'europe', SLOTS);
    const m = (await getSheet(app(), slug, '?city=Martlock')).body;
    expect(m.cost.total).toBe(12500);
    expect(m.cost.partial).toBe(false);
    const c = (await getSheet(app(), slug)).body;
    expect(c.cost.total).toBe(0);
    expect(c.cost.partial).toBe(true);
  });
  test("prices on server west only: a europe build's items are excluded", async () => {
    await sword('Caerleon', 'west');
    const slug = await saveAndGetSlug(app(), 'europe', SLOTS);
    const { body } = await getSheet(app(), slug);
    expect(body.cost.total).toBe(0);
    expect(costItem(body, 'T4_MAIN_SWORD').price).toBeNull();
    expect(costItem(body, 'T4_MAIN_SWORD').excluded).toBe(true);
  });
});

describe('errors', () => {
  let slug = '';
  beforeAll(async () => {
    slug = await saveAndGetSlug(app(), 'europe', { mainhand: { itemId: 'T4_MAIN_SWORD', quality: 1 } });
  });
  test('?city=Atlantis is 400 invalid_query', async () => {
    const r = await getSheet(app(), slug, '?city=Atlantis');
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('invalid_query');
    expect(typeof r.body.message).toBe('string');
  });
  test('?lang=de is 400 invalid_query', async () => {
    const r = await getSheet(app(), slug, '?lang=de');
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('invalid_query');
  });
  test('an unknown slug is 404 build_not_found', async () => {
    const r = await getSheet(app(), 'Zz9Zz9Zz');
    expect(r.status).toBe(404);
    expect(r.body.code).toBe('build_not_found');
  });
});
