// #52 over HTTP: the server-rendered gold page (/<lang>/market/gold), its screen-reader table, periods, the server
// cookie and the empty state. Gold rows are seeded with SQL (the collector is their only writer).
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import {
  chartTableRows,
  goldEmptyTexts,
  goldTexts,
  headingText,
  HOUR_MS,
  listedPrices,
  openGoldPage,
  pageText,
  seedGoldRows,
} from '../support/gold.ts';

const url = process.env.DATABASE_URL ?? '';
let sql: Sql;
beforeAll(() => {
  if (!url) throw new Error('DATABASE_URL is not set: run.sh could not start the test database');
  sql = connect(url);
});
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});
beforeEach(async () => {
  await sql`truncate gold_prices`;
});

// Recent rows: one per hour over the last 48 hours, each half an hour off the hour so the 24-hour boundary never
// lands on a row. Prices 4000 + k (k hours back) tell the rows apart; the 3 old rows (20 days ago) cost 9001-9003.
const recentPrice = (k: number) => 4000 + k;
const RECENT = Array.from({ length: 48 }, (_, k) => recentPrice(k));
const LAST_24H = RECENT.slice(0, 24);
const OLD = [9001, 9002, 9003];
const ALL = [...RECENT, ...OLD];
const sorted = (a: number[]) => [...a].sort((x, y) => x - y);

async function seedEurope() {
  const now = Date.now();
  await seedGoldRows(sql, [
    ...RECENT.map((price, k) => ({ ts: new Date(now - HOUR_MS / 2 - k * HOUR_MS), price })),
    ...OLD.map((price, i) => ({ ts: new Date(now - 20 * 24 * HOUR_MS - i * HOUR_MS), price })),
  ]);
}

describe('given europe gold rows at each of the last 48 hours and 3 rows 20 days ago', () => {
  test('GET /en/market/gold answers 200 and the screen-reader table lists the 48 recent points (time and price), not the old ones', async () => {
    await seedEurope();
    const page = await openGoldPage('en');
    expect(page.status).toBe(200);
    const rows = chartTableRows(page);
    expect(rows.length).toBe(48);
    for (const cells of rows) {
      expect(cells.length).toBeGreaterThanOrEqual(2);
      expect(cells.some((c) => /\d/.test(c) && listedPrices([[c]], ALL).length === 0)).toBe(true); // a time cell
    }
    expect(sorted(listedPrices(rows, ALL))).toEqual(sorted(RECENT));
  });

  test('?period=24h lists only the last 24 hours\' points', async () => {
    await seedEurope();
    const page = await openGoldPage('en', 'period=24h');
    expect(page.status).toBe(200);
    const rows = chartTableRows(page);
    expect(rows.length).toBe(24);
    expect(sorted(listedPrices(rows, ALL))).toEqual(sorted(LAST_24H));
  });

  test('?period=30d lists all 51 points', async () => {
    await seedEurope();
    const page = await openGoldPage('en', 'period=30d');
    expect(page.status).toBe(200);
    const rows = chartTableRows(page);
    expect(rows.length).toBe(51);
    expect(sorted(listedPrices(rows, ALL))).toEqual(sorted(ALL));
  });

  test('an invalid ?period=1y lists the 7-day set', async () => {
    await seedEurope();
    const page = await openGoldPage('en', 'period=1y');
    expect(page.status).toBe(200);
    const rows = chartTableRows(page);
    expect(rows.length).toBe(48);
    expect(sorted(listedPrices(rows, ALL))).toEqual(sorted(RECENT));
  });
});

describe('given west rows and the cookie server=west', () => {
  test('the page lists the west points, not the europe ones', async () => {
    await seedEurope();
    const now = Date.now();
    const WEST = [6001, 6002, 6003];
    await seedGoldRows(
      sql,
      WEST.map((price, i) => ({ ts: new Date(now - HOUR_MS / 2 - i * 3 * HOUR_MS), price, server: 'west' })),
    );
    const page = await openGoldPage('en', '', 'server=west');
    expect(page.status).toBe(200);
    const rows = chartTableRows(page);
    expect(rows.length).toBe(3);
    expect(sorted(listedPrices(rows, [...ALL, ...WEST]))).toEqual(WEST);
  });
});

describe('given no gold rows', () => {
  test('/en/market/gold shows the English empty state', async () => {
    const page = await openGoldPage('en');
    expect(page.status).toBe(200);
    const text = pageText(page);
    const en = goldEmptyTexts('en');
    expect(en.length).toBeGreaterThan(0);
    expect(en.some((s) => text.includes(s.replace(/\s+/g, ' ')))).toBe(true);
    expect(chartTableRows(page).length).toBe(0);
  });

  test('/fr/market/gold shows the French title and the French empty state', async () => {
    const page = await openGoldPage('fr');
    expect(page.status).toBe(200);
    const text = pageText(page);
    const fr = goldEmptyTexts('fr');
    expect(fr.length).toBeGreaterThan(0);
    expect(fr.some((s) => text.includes(s.replace(/\s+/g, ' ')))).toBe(true);
    const enOnly = goldEmptyTexts('en').filter((s) => !fr.includes(s));
    expect(enOnly.some((s) => text.includes(s.replace(/\s+/g, ' ')))).toBe(false);

    const title = headingText(page);
    expect(title).not.toBeNull();
    expect(goldTexts('fr').map((s) => s.replace(/\s+/g, ' ').trim())).toContain(title!);
    expect(headingText(await openGoldPage('en'))).not.toBe(title);
  });
});
