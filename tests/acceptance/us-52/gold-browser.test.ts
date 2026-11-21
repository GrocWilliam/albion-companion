// #52 (browser): the gold chart on screen, the period selector with the language switch, and the link from /market.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { HOUR_MS, numberIn, seedGoldRows, startGoldBrowser } from '../support/gold.ts';

const url = process.env.DATABASE_URL ?? '';
let sql: Sql;
let browser: Awaited<ReturnType<typeof startGoldBrowser>>;

beforeAll(async () => {
  if (!url) throw new Error('DATABASE_URL is not set: run.sh could not start the test database');
  sql = connect(url);
  await sql`truncate gold_prices`;
  const now = Date.now();
  // The same rows as the HTTP tests: one per hour over the last 48 hours (4000-4047) and 3 rows 20 days ago.
  await seedGoldRows(sql, [
    ...Array.from({ length: 48 }, (_, k) => ({ ts: new Date(now - HOUR_MS / 2 - k * HOUR_MS), price: 4000 + k })),
    ...[9001, 9002, 9003].map((price, i) => ({ ts: new Date(now - 20 * 24 * HOUR_MS - i * HOUR_MS), price })),
  ]);
  browser = await startGoldBrowser();
}, 60_000);
afterAll(async () => {
  await browser?.close();
  await sql?.end({ timeout: 5 });
}, 60_000);

describe('given gold rows, when /en/market/gold is shown', () => {
  test('the gold chart shows one line and price labels on its axis', async () => {
    const v = await browser.viewer();
    try {
      await v.open('/en/market/gold');
      expect(await v.chartLineCount()).toBe(1);
      // Price labels: numeric axis texts (not times or dates) in the range of the shown prices' order of magnitude.
      const prices = (await v.chartLabels())
        .filter((t) => t !== '' && !/[:/-]/.test(t))
        .map(numberIn)
        .filter((n) => n >= 1000 && n <= 10000);
      expect(new Set(prices).size).toBeGreaterThanOrEqual(2);
    } finally {
      await v.close();
    }
  });
});

describe('period and language', () => {
  test('from /en/market/gold?period=30d, choosing 24 h gives ?period=24h, then the language switch gives /fr/market/gold?period=24h', async () => {
    const v = await browser.viewer();
    try {
      await v.open('/en/market/gold?period=30d');
      await v.choosePeriod('24h');
      await v.waitForPath('/en/market/gold?period=24h');
      expect(v.path()).toBe('/en/market/gold?period=24h');
      await v.clickLangSwitch();
      await v.waitForPath('/fr/market/gold?period=24h');
      expect(v.path()).toBe('/fr/market/gold?period=24h');
    } finally {
      await v.close();
    }
  });
});

describe('the gold link of the market page', () => {
  test('from /en/market, clicking the gold link opens /en/market/gold', async () => {
    const v = await browser.viewer();
    try {
      await v.open('/en/market');
      await v.clickGoldLink();
      await v.waitForPath('/en/market/gold');
      expect(v.path()).toBe('/en/market/gold');
    } finally {
      await v.close();
    }
  });
});
