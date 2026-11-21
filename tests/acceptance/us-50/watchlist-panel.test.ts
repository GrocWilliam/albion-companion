// #50 (browser): the watchlist panel and the Track buttons of /<lang>/market.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { baseUrl } from '../support/app.ts';
import { connect, type Sql } from '../support/db.ts';
import { emptyDb, makeImport } from '../support/importer.ts';
import { clearWatchlist, getWatchlist, findWatched } from '../support/watchlist.ts';
import { emptyWatchlistTexts, startTrackerBrowser } from '../support/market-watchlist.ts';

const url = process.env.DATABASE_URL ?? '';
let sql: Sql;
let browser: Awaited<ReturnType<typeof startTrackerBrowser>>;

beforeAll(async () => {
  if (!url) throw new Error('DATABASE_URL is not set');
  sql = connect(url);
  await emptyDb(sql);
  const r = await makeImport(url);
  if (r.code !== 0) throw new Error('import failed: ' + r.stderr);
  browser = await startTrackerBrowser();
});
afterAll(async () => {
  await browser?.close();
  await sql?.end({ timeout: 5 });
});
beforeEach(async () => {
  await clearWatchlist(sql);
});

describe('empty watchlist', () => {
  for (const lang of ['en', 'fr'] as const) {
    test(`/${lang}/market shows the ${lang} empty-state text and no watchlist row`, async () => {
      const t = await browser.tracker(baseUrl());
      try {
        await t.open(`/${lang}/market`);
        expect(await t.watchlistRowCount()).toBe(0);
        const text = await t.panelText();
        expect(text).not.toBe('');
        expect(text).not.toMatch(/market_/);
        const mine = emptyWatchlistTexts(lang);
        expect(mine.length).toBeGreaterThan(0);
        expect(mine.some((s) => text.replace(/\s+/g, ' ').includes(s.replace(/\s+/g, ' ')))).toBe(true);
        if (lang === 'fr') {
          const en = emptyWatchlistTexts('en');
          expect(en.some((s) => text.includes(s))).toBe(false);
        }
      } finally {
        await t.close();
      }
    });
  }
});

describe('Track', () => {
  test('clicking Track on T4_BAG keeps the URL, adds a Normal row, shows Tracked disabled, and the API lists 8 locations', async () => {
    const t = await browser.tracker(baseUrl());
    try {
      await t.open('/en/market?q=bag&tier=4');
      expect(await t.trackButtonDisabled('T4_BAG')).toBe(false);
      await t.track('T4_BAG');
      await t.waitForRows(1);
      expect(t.path()).toBe('/en/market?q=bag&tier=4');
      expect(await t.watchlistRowText('T4_BAG')).toMatch(/Bag/);
      expect(await t.watchlistRowText('T4_BAG')).toMatch(/\bNormal\b/);
      expect(await t.trackButtonText('T4_BAG')).toBe('Tracked');
      expect(await t.trackButtonDisabled('T4_BAG')).toBe(true);
      const api = await getWatchlist(baseUrl());
      expect(findWatched(api, 'T4_BAG')?.locations.length).toBe(8);
    } finally {
      await t.close();
    }
  });

  test('an item already watched shows Tracked (disabled) when the page is loaded', async () => {
    const t = await browser.tracker(baseUrl());
    try {
      await t.open('/en/market?q=bag&tier=4');
      await t.track('T4_BAG');
      await t.open('/en/market?q=bag&tier=4');
      expect(await t.trackButtonText('T4_BAG')).toBe('Tracked');
      expect(await t.trackButtonDisabled('T4_BAG')).toBe(true);
    } finally {
      await t.close();
    }
  });
});

describe('remove', () => {
  test('removing T4_BAG from the panel drops the row, shows the empty state, and the API returns no items', async () => {
    const t = await browser.tracker(baseUrl());
    try {
      await t.open('/en/market?q=bag&tier=4');
      await t.track('T4_BAG');
      await t.waitForRows(1);
      await t.remove('T4_BAG');
      await t.waitForRows(0);
      const text = await t.panelText();
      expect(emptyWatchlistTexts('en').some((s) => text.includes(s))).toBe(true);
      const api = await getWatchlist(baseUrl());
      expect(api.body).toEqual({ items: [] });
    } finally {
      await t.close();
    }
  });
});

describe('name link', () => {
  test('clicking a watchlist row name opens /en/market/T4_BAG', async () => {
    const t = await browser.tracker(baseUrl());
    try {
      await t.open('/en/market?q=bag&tier=4');
      await t.track('T4_BAG');
      await t.waitForRows(1);
      expect(await t.watchlistRowHref('T4_BAG')).toBe('/en/market/T4_BAG');
      await t.clickWatchlistName('T4_BAG');
      await t.waitForPath('/en/market/T4_BAG');
    } finally {
      await t.close();
    }
  });
});
