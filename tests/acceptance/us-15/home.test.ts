// #15 criteria: the home page with module cards, freshness and recent items.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { emptyDb, makeImport } from '../support/importer.ts';
import { someItemIds } from '../support/item-sheet.ts';
import {
  DAY,
  HOUR,
  MINUTE,
  cardLink,
  homeElementText,
  homeText,
  openHome,
  recordImportAgo,
  startHomeBrowser,
} from '../support/home.ts';

const url = process.env.DATABASE_URL ?? '';
let sql: Sql;
let browser: Awaited<ReturnType<typeof startHomeBrowser>>;

beforeAll(async () => {
  if (!url) throw new Error('DATABASE_URL is not set');
  sql = connect(url);
  browser = await startHomeBrowser();
});
afterAll(async () => {
  await browser?.close();
  await sql?.end({ timeout: 5 });
});

describe('a migrated database with no import', () => {
  beforeEach(async () => {
    await emptyDb(sql);
  });

  test('GET /en answers 200 with "No catalog import yet" and the three module cards', async () => {
    const page = await openHome('en');
    expect(page.status).toBe(200);
    expect(homeText(page)).toContain('No catalog import yet');
    expect(cardLink(page, 'armory')).toBe('/en/builds');
    expect(cardLink(page, 'market')).toBe('/en/market');
    expect(cardLink(page, 'forge')).toBe('/en/craft');
  });

  test('the cards are titled Armory, Trade Routes and Forge in English', async () => {
    const page = await openHome('en');
    expect(homeElementText(page, 'home-card-armory')).toContain('Armory');
    expect(homeElementText(page, 'home-card-market')).toContain('Trade Routes');
    expect(homeElementText(page, 'home-card-forge')).toContain('Forge');
  });

  test('GET /fr shows "Aucun import du catalogue pour l\'instant" and "Armurerie"', async () => {
    const page = await openHome('fr');
    expect(page.status).toBe(200);
    expect(homeText(page)).toContain("Aucun import du catalogue pour l'instant");
    expect(homeElementText(page, 'home-card-armory')).toContain('Armurerie');
    expect(homeElementText(page, 'home-card-market')).toContain('Routes marchandes');
    expect(cardLink(page, 'forge')).toBe('/fr/craft');
  });
});

describe('the freshness of the catalog', () => {
  beforeEach(async () => {
    await emptyDb(sql);
  });

  test('an import finished 12 minutes ago: "Catalog imported 12 min ago" / "Catalogue importé il y a 12 min"', async () => {
    await recordImportAgo(sql, 12 * MINUTE + 20_000);
    expect(homeElementText(await openHome('en'), 'home-freshness')).toBe('Catalog imported 12 min ago');
    expect(homeElementText(await openHome('fr'), 'home-freshness')).toBe('Catalogue importé il y a 12 min');
  });

  test('an import finished 3 hours ago: "Catalog imported 3 h ago"', async () => {
    await recordImportAgo(sql, 3 * HOUR + 5 * MINUTE);
    expect(homeElementText(await openHome('en'), 'home-freshness')).toBe('Catalog imported 3 h ago');
    expect(homeElementText(await openHome('fr'), 'home-freshness')).toBe('Catalogue importé il y a 3 h');
  });

  test('an import finished 3 days ago: "Catalog imported 3 d ago" / "Catalogue importé il y a 3 j"', async () => {
    await recordImportAgo(sql, 3 * DAY + HOUR);
    expect(homeElementText(await openHome('en'), 'home-freshness')).toBe('Catalog imported 3 d ago');
    expect(homeElementText(await openHome('fr'), 'home-freshness')).toBe('Catalogue importé il y a 3 j');
  });

  test('an import finished 50 hours ago is shown in days (floored: 2 d)', async () => {
    await recordImportAgo(sql, 50 * HOUR);
    expect(homeElementText(await openHome('en'), 'home-freshness')).toBe('Catalog imported 2 d ago');
  });
});

describe('the recently viewed items (browser)', () => {
  beforeAll(async () => {
    await emptyDb(sql);
    const r = await makeImport(url);
    if (r.code !== 0) throw new Error('import failed: ' + r.stderr);
  });

  test('an empty localStorage shows "No item viewed yet."', async () => {
    const v = await browser.visitor();
    try {
      await v.openHome('en');
      expect(await v.emptyText()).toBe('No item viewed yet.');
      expect(await v.recentItems()).toEqual([]);
    } finally {
      await v.close();
    }
  });

  test('after visiting T4_BAG then T5_MAIN_SWORD@2, the list shows the sword first and the bag second, linked to their sheets', async () => {
    const v = await browser.visitor();
    try {
      await v.visitSheet('T4_BAG');
      await v.visitSheet('T5_MAIN_SWORD@2');
      await v.openHome('en');
      const shown = await v.recentItems();
      expect(shown.length).toBe(2);
      expect(shown[0].text).toContain('T5_MAIN_SWORD@2');
      expect(shown[0].href).toBe('/en/market/' + encodeURIComponent('T5_MAIN_SWORD@2'));
      expect(shown[1].text).toContain('T4_BAG');
      expect(shown[1].href).toBe('/en/market/T4_BAG');
      expect(await v.emptyText()).toBeNull();
    } finally {
      await v.close();
    }
  });

  test('after visiting 10 different sheets, exactly 8 recent items are shown, the latest first', async () => {
    const ids = await someItemIds(sql, 10);
    expect(ids.length).toBe(10);
    const v = await browser.visitor();
    try {
      for (const id of ids) await v.visitSheet(id);
      await v.openHome('en');
      const shown = await v.recentItems();
      expect(shown.length).toBe(8);
      expect(shown[0].text).toContain(ids[9]);
    } finally {
      await v.close();
    }
  });
});
