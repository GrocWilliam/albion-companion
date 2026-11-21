// #53 (browser unless stated): the price history chart of the item sheet.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { baseUrl } from '../support/app.ts';
import { getPage } from '../support/layout.ts';
import { numberIn } from '../support/gold.ts';
import { seedHistory } from '../support/history.ts';
import { seedCities } from '../support/item-prices.ts';
import { makeImport } from '../support/importer.ts';
import { listedDependencies } from '../support/repo.ts';
import {
  historyEmptyTexts,
  historyErrorTexts,
  serverRenderedHistoryRows,
  showsOneOf,
  startChartBrowser,
} from '../support/history-chart.ts';

const url = process.env.DATABASE_URL ?? '';
let sql: Sql;
let browser: Awaited<ReturnType<typeof startChartBrowser>>;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(Date.now() - ms);

// T4_BAG, quality 1, europe, scale 6: Martlock and Caerleon at 4 timestamps (distinct prices and counts).
const SEEDED = [
  ...[0.5, 1, 2, 2.5].map((d, i) => ({ city: 'Martlock', age: d * DAY, avg: 654_001 + i * 10, count: 3 + i })),
  ...[0.5, 1, 2, 2.5].map((d, i) => ({ city: 'Caerleon', age: d * DAY, avg: 754_001 + i * 10, count: 30 + i })),
];
async function seedBase() {
  await sql`truncate price_history, price_snapshots`;
  for (const r of SEEDED) await seedHistory(sql, { city: r.city, ts: ago(r.age), avg: r.avg, count: r.count });
}

beforeAll(async () => {
  if (!url) throw new Error('DATABASE_URL is not set: run.sh could not start the test database');
  sql = connect(url);
  expect((await makeImport(url)).code).toBe(0);
  browser = await startChartBrowser();
}, 60_000);
afterAll(async () => {
  await browser?.close();
  await sql?.end({ timeout: 5 });
}, 60_000);

describe('the chart loads in the browser, not on the server', () => {
  test('GET /en/market/T4_BAG contains no history point; the browser requests the history and draws 2 lines with a legend', async () => {
    await seedBase();
    const page = await getPage('/en/market/T4_BAG');
    expect(page.status).toBe(200);
    expect(serverRenderedHistoryRows(page)).toEqual([]);
    for (const r of SEEDED) {
      expect(page.html).not.toContain(String(r.avg));
      expect(page.html).not.toContain(new Intl.NumberFormat('en-US').format(r.avg));
    }

    const v = await browser.visitor();
    try {
      await v.open('/en/market/T4_BAG');
      await v.waitForSettled();
      const req = v.requests()[0];
      expect(req.item).toBe('T4_BAG');
      expect(req.quality).toBe('1');
      expect(req.scale).toBe('6');
      expect(req.city).toBeNull();
      expect(await v.lineCount()).toBe(2);
      const legend = await v.legend();
      expect(legend).toContain('Caerleon');
      expect(legend).toContain('Martlock');
    } finally {
      await v.close();
    }
  });
});

describe('the legend toggles the lines', () => {
  test('clicking Martlock shows 1 line, clicking it again shows 2', async () => {
    await seedBase();
    const v = await browser.visitor();
    try {
      await v.open('/en/market/T4_BAG');
      await v.waitForSettled();
      expect(await v.lineCount()).toBe(2);
      await v.clickLegend('Martlock');
      expect(await v.lineCount()).toBe(1);
      await v.clickLegend('Martlock');
      expect(await v.lineCount()).toBe(2);
    } finally {
      await v.close();
    }
  });
});

describe('volume bars and the screen-reader table', () => {
  test('4 volume bars; the table lists 8 rows with time, city, average price and volume', async () => {
    await seedBase();
    const v = await browser.visitor();
    try {
      await v.open('/en/market/T4_BAG');
      await v.waitForSettled();
      expect(await v.barCount()).toBe(4);
      const rows = await v.tableRows();
      expect(rows.length).toBe(8);
      expect((await v.tableHeaders()).length).toBeGreaterThanOrEqual(4);
      for (const h of await v.tableHeaders()) expect(h).not.toMatch(/^market_|^common_/);
      for (const r of SEEDED) {
        const row = rows.find(
          (cells) => cells.some((c) => c === r.city) && cells.some((c) => numberIn(c) === r.avg),
        );
        expect(row).toBeDefined();
        expect(row!.some((c) => numberIn(c) === r.count)).toBe(true);
        expect(row!.filter((c) => c !== '').length).toBeGreaterThanOrEqual(4);
      }
    } finally {
      await v.close();
    }
  });
});

describe('period and step in the history request', () => {
  test('?period=24h&scale=1 requests scale 1 from 24 h before to, and draws only scale 1 points', async () => {
    await seedBase();
    // 3 scale 1 points for Martlock in the last 24 h; the scale 6 rows seeded above (12 h ago) must not be drawn.
    for (const h of [1, 3, 5]) await seedHistory(sql, { city: 'Martlock', scale: 1, ts: ago(h * HOUR), avg: 5000 + h, count: 2 });
    const v = await browser.visitor();
    try {
      await v.open('/en/market/T4_BAG?period=24h&scale=1');
      await v.waitForSettled();
      const req = v.requests()[0];
      expect(req.scale).toBe('1');
      expect(Math.abs(req.to - req.from - DAY)).toBeLessThanOrEqual(5 * 60_000);
      const rows = await v.tableRows();
      expect(rows.length).toBe(3);
      expect(await v.barCount()).toBe(3);
    } finally {
      await v.close();
    }
  });

  test('?period=1y&scale=2 falls back to 7 days and scale 6', async () => {
    await seedBase();
    const v = await browser.visitor();
    try {
      await v.open('/en/market/T4_BAG?period=1y&scale=2');
      await v.waitForSettled();
      const req = v.requests()[0];
      expect(req.scale).toBe('6');
      expect(Math.abs(req.to - req.from - 7 * DAY)).toBeLessThanOrEqual(5 * 60_000);
    } finally {
      await v.close();
    }
  });
});

describe('the selectors', () => {
  test('from ?quality=2&period=7d&scale=6, the 24 h step gives scale=24 and a new request; period 30 d gives period=30d', async () => {
    await seedBase();
    const v = await browser.visitor();
    try {
      await v.open('/en/market/T4_BAG?quality=2&period=7d&scale=6');
      await v.waitForSettled();
      await v.chooseScale('24');
      await v.waitForPath('/en/market/T4_BAG?quality=2&period=7d&scale=24');
      await v.waitForRequestWithScale('24');
      const last = v.requests().at(-1)!;
      expect(last.scale).toBe('24');
      expect(last.quality).toBe('2');
      await v.choosePeriod('30d');
      await v.waitForPath('/en/market/T4_BAG?quality=2&period=30d&scale=24');
      expect(v.path()).toBe('/en/market/T4_BAG?quality=2&period=30d&scale=24');
    } finally {
      await v.close();
    }
  });
});

describe('empty state', () => {
  test('without history the chart area shows the English empty state, and the French one on /fr', async () => {
    await sql`truncate price_history, price_snapshots`;
    const v = await browser.visitor();
    try {
      for (const lang of ['en', 'fr'] as const) {
        await v.open(`/${lang}/market/T4_BAG`);
        await v.waitForSettled();
        expect(showsOneOf(await v.chartText(), historyEmptyTexts(lang))).toBe(true);
        expect(historyEmptyTexts(lang).length).toBeGreaterThan(0);
      }
      expect(historyEmptyTexts('en')).not.toEqual(historyEmptyTexts('fr'));
    } finally {
      await v.close();
    }
  });
});

describe('failed request', () => {
  test('a 500 shows the error panel in the chart area and the price table still has 8 rows', async () => {
    await seedBase();
    await seedCities(sql);
    const v = await browser.visitor();
    try {
      await v.failHistory();
      await v.open('/en/market/T4_BAG');
      await v.waitForSettled();
      expect(historyErrorTexts('en').length).toBeGreaterThan(0);
      expect(showsOneOf(await v.chartText(), historyErrorTexts('en'))).toBe(true);
      expect(showsOneOf(await v.chartText(), historyEmptyTexts('en'))).toBe(false);
      expect(await v.priceRowCount()).toBe(8);
    } finally {
      await v.close();
    }
  });
});

describe('language switch', () => {
  test('keeps quality, period and scale, and the legend shows French city names', async () => {
    await sql`truncate price_history, price_snapshots`;
    for (const city of ['Black Market', 'Martlock'])
      for (const d of [1, 2, 3]) await seedHistory(sql, { city, quality: 3, scale: 24, ts: ago(d * DAY), avg: 4000 + d, count: 5 });
    const v = await browser.visitor();
    try {
      await v.open('/en/market/T4_BAG?quality=3&period=30d&scale=24');
      await v.waitForSettled();
      expect(await v.legend()).toContain('Black Market');
      await v.clickLangSwitch();
      await v.waitForPath('/fr/market/T4_BAG?quality=3&period=30d&scale=24');
      await v.waitForSettled();
      expect(v.path()).toBe('/fr/market/T4_BAG?quality=3&period=30d&scale=24');
      const legend = await v.legend();
      expect(legend).toContain('Marché noir');
      expect(legend).toContain('Martlock');
    } finally {
      await v.close();
    }
  });
});

describe('the repository', () => {
  test('package.json has no chart library dependency', () => {
    const banned = /^(@[^/]+\/)?(chart\.js|d3|echarts|apexcharts|recharts|plotly|uplot|layercake)([-.].*)?$/i;
    expect(listedDependencies().filter((name) => banned.test(name))).toEqual([]);
  });
});
void baseUrl;
