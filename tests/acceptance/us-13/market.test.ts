// #13 criteria: the market search page.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { emptyDb, makeImport } from '../support/importer.ts';
import { categoryOf } from '../support/catalog.ts';
import {
  categoryLabel,
  emptyText,
  openMarket,
  resultCount,
  resultRows,
  rowIds,
  selectedOption,
  showsEmptyState,
  startShopperBrowser,
} from '../support/market.ts';

const url = process.env.DATABASE_URL ?? '';
let sql: Sql;
let browser: Awaited<ReturnType<typeof startShopperBrowser>>;

beforeAll(async () => {
  if (!url) throw new Error('DATABASE_URL is not set');
  sql = connect(url);
  await emptyDb(sql);
  const r = await makeImport(url);
  if (r.code !== 0) throw new Error('import failed: ' + r.stderr);
  browser = await startShopperBrowser();
});
afterAll(async () => {
  await browser?.close();
  await sql?.end({ timeout: 5 });
});

describe('search by name and tier', () => {
  test('GET /en/market?q=bag&tier=4 lists exactly T4_BAG with name, tier, link and icon', async () => {
    const page = await openMarket('en', 'q=bag&tier=4');
    expect(page.status).toBe(200);
    const rows = resultRows(page);
    expect(rows.map((r) => r.id)).toEqual(['T4_BAG']);
    const row = rows[0];
    expect(row.text).toContain('Bag');
    expect(row.cells.join(' ')).toMatch(/4/);
    expect(row.href).toBe('/en/market/T4_BAG');
    expect(row.imgSrc).toBe('https://render.albiononline.com/v1/item/T4_BAG.png');
  });
});

describe('filters in the query string (browser)', () => {
  test('typing bag, selecting tier 4 and submitting gives /en/market?q=bag&tier=4 with T4_BAG', async () => {
    const user = await browser.shopper();
    try {
      await user.open('/en/market');
      await user.type('bag');
      await user.chooseTier('4');
      await user.submit();
      await user.waitForPath('/en/market?q=bag&tier=4');
      expect(await user.resultIds()).toContain('T4_BAG');
    } finally {
      await user.close();
    }
  });

  test('switching language keeps the filters: /fr/market?q=bag&tier=4 with French names and headers', async () => {
    const user = await browser.shopper();
    try {
      await user.open('/en/market?q=bag&tier=4');
      const enIds = await user.resultIds();
      await user.clickLangSwitch();
      await user.waitForPath('/fr/market?q=bag&tier=4');
      expect(await user.searchText()).toBe('bag');
      expect(await user.shownTier()).toBe('4');
      expect(await user.resultIds()).toEqual(enIds);
      for (const name of await user.resultNames()) expect(name).toContain('Sac');
      const body = await user.bodyText();
      expect(body).toContain('Nom');
      expect(body).toContain('Catégorie');
      expect(await user.navText('header-nav-market')).toBe('Routes marchandes');
    } finally {
      await user.close();
    }
  });
});

describe('empty result', () => {
  test('GET /en/market?q=zzzzzz shows the English empty state and no row', async () => {
    const page = await openMarket('en', 'q=zzzzzz');
    expect(page.status).toBe(200);
    expect(showsEmptyState(page)).toBe(true);
    expect(emptyText(page)).toContain('No item matches this search.');
    expect(resultRows(page)).toHaveLength(0);
  });

  test('GET /fr/market?q=zzzzzz shows the French empty state', async () => {
    const page = await openMarket('fr', 'q=zzzzzz');
    expect(page.status).toBe(200);
    expect(emptyText(page)).toContain('Aucun objet ne correspond à cette recherche.');
    expect(resultRows(page)).toHaveLength(0);
  });
});

describe('enchantment filter', () => {
  test('GET /en/market?q=sword&enchantment=2 lists the three .2 swords and "3 results"', async () => {
    const page = await openMarket('en', 'q=sword&enchantment=2');
    expect(page.status).toBe(200);
    expect(rowIds(page).sort()).toEqual(['T4_MAIN_SWORD@2', 'T5_MAIN_SWORD@2', 'T6_MAIN_SWORD@2']);
    expect(resultCount(page)).toBe('3 results');
  });
});

describe('invalid filter', () => {
  test('GET /en/market?tier=9 answers 200 and lists as if no tier were given', async () => {
    const bad = await openMarket('en', 'tier=9');
    const none = await openMarket('en');
    expect(bad.status).toBe(200);
    expect(rowIds(bad).length).toBeGreaterThan(0);
    expect(rowIds(bad)).toEqual(rowIds(none));
  });
});

describe('no criteria', () => {
  test('GET /en/market shows 20 rows ordered by item id', async () => {
    const page = await openMarket('en');
    expect(page.status).toBe(200);
    const expected = (await sql`select item_id from items order by item_id limit 20`).map((r) => r.item_id as string);
    expect(expected).toHaveLength(20);
    expect(rowIds(page)).toEqual(expected);
  });
});

describe('category filter', () => {
  test("GET /en/market?category=<T4_BAG's category> shows that label on every row and selects it", async () => {
    const category = (await categoryOf(sql, 'T4_BAG'))?.category;
    expect(category).toBeTruthy();
    const page = await openMarket('en', 'category=' + encodeURIComponent(category!));
    expect(page.status).toBe(200);
    const rows = resultRows(page);
    expect(rows.map((r) => r.id)).toContain('T4_BAG');
    const label = categoryLabel('en', category!);
    for (const row of rows) expect(row.cells[3]).toBe(label);
    expect(selectedOption(page, 'market-filter-category')).toBe(category!);
  });
});

describe('small screen (browser)', () => {
  test('/en/market at 375 px shows the search input and the results with no horizontal page scroll', async () => {
    const user = await browser.shopper(375);
    try {
      await user.open('/en/market');
      await user.resultIds();
      expect(await user.searchInputVisible()).toBe(true);
      expect(await user.resultsVisible()).toBe(true);
      expect(await user.horizontalOverflow()).toBeLessThanOrEqual(1);
    } finally {
      await user.close();
    }
  });
});
