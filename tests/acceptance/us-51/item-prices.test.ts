// #51 over HTTP: the price table of the item sheet. run.sh starts the built app (BASE_URL) with
// PRICE_CACHE_SECONDS=0 and STALE_AFTER_HOURS=6 on a migrated test db holding the item fixture; snapshots are SQL.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { makeImport } from '../support/importer.ts';
import { CITIES, clearSnapshots } from '../support/prices.ts';
import {
  buyOf,
  enNumber,
  normSpaces,
  occurrences,
  openSheetWithPrices,
  priceRows,
  seedCities,
  sellOf,
  showsPriceTable,
} from '../support/item-prices.ts';
import { showsErrorPage } from '../support/item-sheet.ts';

const url = process.env.DATABASE_URL ?? '';
let sql: Sql;

beforeAll(async () => {
  if (!url) throw new Error('DATABASE_URL is not set: run.sh could not start the test database');
  sql = connect(url);
  expect((await makeImport(url)).code).toBe(0);
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});
beforeEach(async () => {
  await clearSnapshots(sql);
});

/** Positions of the pieces must follow the column order: name, min sell, its age, max buy, its age. */
const inOrder = (text: string, parts: string[]) => {
  let at = -1;
  for (const p of parts) {
    const i = text.indexOf(p, at + 1);
    if (i === -1) return false;
    at = i;
  }
  return true;
};

describe('given fresh T4_BAG snapshots for the 8 cities, GET /en/market/T4_BAG', () => {
  test('answers 200 with 8 rows in city order, prices with separators and two "12 min ago" ages', async () => {
    await seedCities(sql, { ageMinutes: 12 });
    const page = await openSheetWithPrices('en', 'T4_BAG');
    expect(page.status).toBe(200);
    expect(showsPriceTable(page)).toBe(true);
    const rows = priceRows(page);
    expect(rows.length).toBe(8);
    for (const [i, city] of CITIES.entries()) {
      const text = rows[i];
      expect(text.startsWith(city)).toBe(true);
      expect(inOrder(text, [city, enNumber(sellOf(i)), '12 min ago', enNumber(buyOf(i)), '12 min ago'])).toBe(true);
      expect(occurrences(text, '12 min ago')).toBe(2);
    }
  });
});

describe('given no snapshot for Thetford', () => {
  test('the Thetford row shows "no data" twice in English', async () => {
    await seedCities(sql, { skip: ['Thetford'] });
    const rows = priceRows(await openSheetWithPrices('en', 'T4_BAG'));
    expect(rows.length).toBe(8);
    const thetford = rows[7];
    expect(thetford.startsWith('Thetford')).toBe(true);
    expect(occurrences(thetford, 'no data')).toBe(2);
    expect(thetford).not.toMatch(/\d{2}/);
  });

  test('on /fr/market/T4_BAG it shows "pas de données" and the Black Market row is "Marché noir"', async () => {
    await seedCities(sql, { skip: ['Thetford'] });
    const page = await openSheetWithPrices('fr', 'T4_BAG');
    expect(page.status).toBe(200);
    const rows = priceRows(page);
    expect(rows.length).toBe(8);
    expect(occurrences(rows[7], 'pas de données')).toBe(2);
    expect(rows[0].startsWith('Marché noir')).toBe(true);
    expect(rows[0]).not.toContain('Black Market');
  });
});

describe('the quality parameter', () => {
  test('?quality=3 shows the quality 3 prices', async () => {
    await seedCities(sql, { quality: 1 });
    await seedCities(sql, { quality: 3 });
    const rows = priceRows(await openSheetWithPrices('en', 'T4_BAG', '?quality=3'));
    expect(rows.length).toBe(8);
    for (const [i] of CITIES.entries()) {
      expect(rows[i]).toContain(enNumber(sellOf(i, 3)));
      expect(rows[i]).toContain(enNumber(buyOf(i, 3)));
      expect(rows[i]).not.toContain(enNumber(sellOf(i, 1)));
    }
  });

  test('?quality=9 answers 200 with the quality 1 prices', async () => {
    await seedCities(sql, { quality: 1 });
    await seedCities(sql, { quality: 3 });
    const page = await openSheetWithPrices('en', 'T4_BAG', '?quality=9');
    expect(page.status).toBe(200);
    const rows = priceRows(page);
    expect(rows[0]).toContain(enNumber(sellOf(0, 1)));
    expect(rows[0]).not.toContain(enNumber(sellOf(0, 3)));
  });
});

describe('when AODP and the collector are down', () => {
  test('snapshots dated 10 h ago are shown marked stale, with no error panel', async () => {
    await seedCities(sql, { ageMinutes: 600 });
    const page = await openSheetWithPrices('en', 'T4_BAG');
    expect(page.status).toBe(200);
    expect(showsErrorPage(page)).toBe(false);
    const rows = priceRows(page);
    expect(rows.length).toBe(8);
    for (const [i, row] of rows.entries()) {
      expect(row).toContain(enNumber(sellOf(i)));
      expect(occurrences(row, '10 h ago')).toBe(2);
    }
    expect(occurrences(page.html, 'aria-label="Stale"')).toBeGreaterThanOrEqual(8);
  });
});

describe('the server cookie', () => {
  test('server=west shows the west prices', async () => {
    await seedCities(sql, { server: 'europe' });
    await seedCities(sql, { server: 'west', quality: 1 }).then(async () => {
      await sql`update price_snapshots set sell_price_min = sell_price_min + 5000000 where server = 'west'`;
    });
    const west = priceRows(await openSheetWithPrices('en', 'T4_BAG', '', 'server=west'));
    expect(west[0]).toContain(enNumber(sellOf(0) + 5_000_000));
    const europe = priceRows(await openSheetWithPrices('en', 'T4_BAG'));
    expect(europe[0]).toContain(enNumber(sellOf(0)));
    expect(normSpaces(europe[0])).not.toContain(enNumber(sellOf(0) + 5_000_000));
  });
});
