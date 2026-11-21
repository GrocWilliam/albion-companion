// #51 (browser): stale icons, quality selector, language switch and Track/Untrack on the item sheet.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { baseUrl } from '../support/app.ts';
import { connect, type Sql } from '../support/db.ts';
import { makeImport } from '../support/importer.ts';
import { CITIES, clearSnapshots } from '../support/prices.ts';
import { seedCities, startSheetBrowser } from '../support/item-prices.ts';
import { clearWatchlist, findWatched, getWatchlist } from '../support/watchlist.ts';

const url = process.env.DATABASE_URL ?? '';
let sql: Sql;
let browser: Awaited<ReturnType<typeof startSheetBrowser>>;

beforeAll(async () => {
  if (!url) throw new Error('DATABASE_URL is not set');
  sql = connect(url);
  expect((await makeImport(url)).code).toBe(0);
  browser = await startSheetBrowser();
}, 120_000);
afterAll(async () => {
  await browser?.close();
  await sql?.end({ timeout: 5 });
}, 60_000);
beforeEach(async () => {
  await clearSnapshots(sql);
  await clearWatchlist(sql);
});

describe('stale values', () => {
  test('Martlock dated 7 h ago (STALE_AFTER_HOURS=6) shows the Stale icon, the other rows do not', async () => {
    await seedCities(sql, { ageMinutes: 12, ageByCity: { Martlock: 420 } });
    const v = await browser.visitor();
    try {
      await v.open('/en/market/T4_BAG');
      expect(await v.rowCount()).toBe(8);
      expect(await v.staleIcons('Martlock', 'Stale')).toBeGreaterThan(0);
      for (const city of CITIES.filter((c) => c !== 'Martlock'))
        expect(await v.staleIcons(city, 'Stale')).toBe(0);
    } finally {
      await v.close();
    }
  });
});

describe('quality selector', () => {
  test('selecting quality 4 keeps period and scale in the URL', async () => {
    await seedCities(sql);
    const v = await browser.visitor();
    try {
      await v.open('/en/market/T4_BAG?quality=1&period=30d&scale=24');
      await v.selectQuality(4);
      await v.waitForPath('/en/market/T4_BAG?quality=4&period=30d&scale=24');
      expect(await v.shownQuality()).toBe('4');
    } finally {
      await v.close();
    }
  });

  test('?quality=3 shows 3 in the selector', async () => {
    await seedCities(sql, { quality: 3 });
    const v = await browser.visitor();
    try {
      await v.open('/en/market/T4_BAG?quality=3');
      expect(await v.shownQuality()).toBe('3');
    } finally {
      await v.close();
    }
  });
});

describe('language switch', () => {
  test('keeps quality, period and scale', async () => {
    await seedCities(sql, { quality: 3 });
    const v = await browser.visitor();
    try {
      await v.open('/en/market/T4_BAG?quality=3&period=30d&scale=24');
      await v.clickLangSwitch();
      await v.waitForPath('/fr/market/T4_BAG?quality=3&period=30d&scale=24');
    } finally {
      await v.close();
    }
  });
});

describe('Track / Untrack', () => {
  test('Track lists T4_BAG with 8 locations in the watchlist, Untrack removes it', async () => {
    await seedCities(sql);
    const v = await browser.visitor();
    try {
      await v.open('/en/market/T4_BAG');
      expect(await v.trackButtonText()).toBe('Track');
      await v.clickTrack();
      await v.waitForTrackButton('Untrack');
      const after = findWatched(await getWatchlist(baseUrl()), 'T4_BAG');
      expect(after?.locations.length).toBe(8);
      await v.clickTrack();
      await v.waitForTrackButton('Track');
      expect(findWatched(await getWatchlist(baseUrl()), 'T4_BAG')).toBeUndefined();
    } finally {
      await v.close();
    }
  });
});
