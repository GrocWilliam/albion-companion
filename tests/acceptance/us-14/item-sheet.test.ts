// #14 criteria: the item sheet page and the recently viewed items.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { emptyDb, makeImport } from '../support/importer.ts';
import { deleteItem, getItemSheet, insertItemWithoutFrench, itemWithoutRecipe } from '../support/catalog.ts';
import {
  errorStatus,
  expectedResources,
  openItemSheet,
  recipeResources,
  sheetEnchantment,
  sheetName,
  sheetText,
  sheetTier,
  showsErrorPage,
  showsHeaderAndFooter,
  showsImage,
  showsNoRecipe,
  someItemIds,
  startBrowsingBrowser,
} from '../support/item-sheet.ts';

const url = process.env.DATABASE_URL ?? '';
let sql: Sql;
let browser: Awaited<ReturnType<typeof startBrowsingBrowser>>;

beforeAll(async () => {
  if (!url) throw new Error('DATABASE_URL is not set');
  sql = connect(url);
  await emptyDb(sql);
  const r = await makeImport(url);
  if (r.code !== 0) throw new Error('import failed: ' + r.stderr);
  browser = await startBrowsingBrowser();
});
afterAll(async () => {
  await browser?.close();
  await sql?.end({ timeout: 5 });
});

const norm = (s: string) => s.replace(/[\s  ]+/g, ' ');

describe('the sheet of T5_MAIN_SWORD@2 in English', () => {
  test('GET /en/market/T5_MAIN_SWORD@2 shows name, tier 5, enchantment 2, the icon and the recipe resources', async () => {
    const id = 'T5_MAIN_SWORD@2';
    const expected = await getItemSheet(id, 'lang=en');
    expect(expected.status).toBe(200);
    const page = await openItemSheet('en', id);
    expect(page.status).toBe(200);
    expect(sheetName(page)).toContain(expected.body.name);
    expect(sheetTier(page)).toMatch(/5/);
    expect(sheetEnchantment(page)).toMatch(/2/);
    expect(showsImage(page, `https://render.albiononline.com/v1/item/${id}.png`)).toBe(true);

    const resources = await expectedResources(getItemSheet, id, 'en');
    expect(resources.length).toBeGreaterThan(0);
    const shown = recipeResources(page);
    expect(shown.map((r) => r.href)).toEqual(resources.map((r) => `/en/market/${r.id}`));
    resources.forEach((r, i) => {
      expect(norm(shown[i].text)).toContain(r.name);
      expect(shown[i].text).toMatch(new RegExp(`(^|\\D)${r.count}\\s*×`));
    });
  });
});

describe('the sheet of T4_BAG in French', () => {
  test('GET /fr/market/T4_BAG shows a name containing Sac and French resource names linking under /fr/market/', async () => {
    const id = 'T4_BAG';
    const page = await openItemSheet('fr', id);
    expect(page.status).toBe(200);
    expect(sheetName(page)).toContain('Sac');
    const resources = await expectedResources(getItemSheet, id, 'fr');
    expect(resources.length).toBeGreaterThan(0);
    const shown = recipeResources(page);
    expect(shown.map((r) => r.href)).toEqual(resources.map((r) => `/fr/market/${r.id}`));
    resources.forEach((r, i) => expect(norm(shown[i].text)).toContain(r.name));
  });
});

describe('following a recipe resource (browser)', () => {
  test('clicking the first resource of T5_MAIN_SWORD@2 opens that resource sheet with its name', async () => {
    const resources = await expectedResources(getItemSheet, 'T5_MAIN_SWORD@2', 'en');
    const first = resources[0];
    const user = await browser.visitor();
    try {
      await user.openSheet('en', 'T5_MAIN_SWORD@2');
      await user.clickFirstRecipeResource();
      await user.waitForPath(`/en/market/${first.id}`);
      expect(await user.shownName()).toContain(first.name);
    } finally {
      await user.close();
    }
  });
});

describe('an item without recipe', () => {
  test('its English page shows "This item cannot be crafted."', async () => {
    const id = await itemWithoutRecipe(sql);
    expect(id).toBeDefined();
    const page = await openItemSheet('en', id!);
    expect(page.status).toBe(200);
    expect(showsNoRecipe(page)).toBe(true);
    expect(sheetText(page)).toContain('This item cannot be crafted.');
  });
});

describe('an item whose French name is null', () => {
  test('GET /fr/market/<id> shows its English name', async () => {
    const id = 'ZZ_T4_NO_FRENCH';
    await insertItemWithoutFrench(sql, id, 'Zz Nameless Relic');
    try {
      const page = await openItemSheet('fr', id);
      expect(page.status).toBe(200);
      expect(sheetName(page)).toContain('Zz Nameless Relic');
    } finally {
      await deleteItem(sql, id);
    }
  });
});

describe('an unknown item', () => {
  test('GET /en/market/NOPE is a 404 themed error page with the header and footer', async () => {
    const page = await openItemSheet('en', 'NOPE');
    expect(page.status).toBe(404);
    expect(showsErrorPage(page)).toBe(true);
    expect(errorStatus(page)).toContain('404');
    expect(sheetText(page)).toContain('Page not found');
    expect(showsHeaderAndFooter(page)).toBe(true);
  });

  test('GET /fr/market/NOPE says "Page introuvable"', async () => {
    const page = await openItemSheet('fr', 'NOPE');
    expect(page.status).toBe(404);
    expect(sheetText(page)).toContain('Page introuvable');
  });
});

describe('recently viewed items (browser)', () => {
  test('visiting 9 sheets keeps the last 8 ids, most recent first; revisiting moves one to the front', async () => {
    const ids = await someItemIds(sql, 9);
    expect(ids.length).toBe(9);
    const user = await browser.visitor();
    try {
      await user.openMarket('en');
      expect(await user.recentItems()).toBeNull();
      for (const id of ids) await user.openSheet('en', id);
      const last8 = ids.slice(1).reverse();
      expect(await user.recentItems()).toEqual(last8);

      const again = last8[4];
      await user.openSheet('en', again);
      expect(await user.recentItems()).toEqual([again, ...last8.filter((i) => i !== again)]);
    } finally {
      await user.close();
    }
  });
});
