// The price history chart of the item sheet /<lang>/market/<itemId>: HTTP reads of the server-rendered HTML and a
// browser visitor recording the /api/prices/history requests. Actions and reads only: expected values stay in tests.
import { createRequire } from 'node:module';
import { baseUrl } from './app.ts';
import type { Page } from './layout.ts';
import { chartTableRows } from './gold.ts';
import { catalogTexts } from './market-watchlist.ts';

export { chartTableRows };

/** Rows of the history chart's screen-reader table in a server-rendered page (none expected: points load later). */
export const serverRenderedHistoryRows = (page: Page) => chartTableRows(page, 'market-history-chart');

/** Catalog texts of the chart's empty state / error panel: `market_` keys mentioning history and empty / error. */
export const historyEmptyTexts = (lang: 'en' | 'fr') => catalogTexts(lang, /history.*empty|empty.*history/i);
export const historyErrorTexts = (lang: 'en' | 'fr') => catalogTexts(lang, /history.*error|error.*history/i);

/** Whether `text` shows one of the catalog messages (their `{placeholder}` parts ignored). */
export function showsOneOf(text: string, messages: string[]): boolean {
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
  return messages.some((msg) =>
    msg
      .split(/\{[^}]*\}/)
      .map(norm)
      .filter((f) => f !== '')
      .every((f) => norm(text).includes(f)),
  );
}

export type HistoryRequest = { item: string | null; quality: string | null; scale: string | null; city: string | null; from: number; to: number };
export type SheetCharts = {
  open: (path: string) => Promise<void>;
  /** Makes every history request answer 500 (call before open). */
  failHistory: () => Promise<void>;
  path: () => string;
  waitForPath: (path: string) => Promise<void>;
  /** The /api/prices/history requests made so far. */
  requests: () => HistoryRequest[];
  /** Waits until a history request with this scale was made (and its response settled). */
  waitForRequestWithScale: (scale: string) => Promise<void>;
  /** Waits until the chart has drawn at least one line, or shows text other than a skeleton (empty/error). */
  waitForSettled: () => Promise<void>;
  lineCount: () => Promise<number>;
  barCount: () => Promise<number>;
  /** Texts of the legend buttons (buttons inside the chart). */
  legend: () => Promise<string[]>;
  clickLegend: (city: string) => Promise<void>;
  /** Data rows of the screen-reader table (cell texts) and its header texts. */
  tableRows: () => Promise<string[][]>;
  tableHeaders: () => Promise<string[]>;
  chartText: () => Promise<string>;
  priceRowCount: () => Promise<number>;
  choosePeriod: (value: string) => Promise<void>;
  chooseScale: (value: string) => Promise<void>;
  clickLangSwitch: () => Promise<void>;
  close: () => Promise<void>;
};

/** One browser per test file. Images are aborted; the network is never reached. */
export async function startChartBrowser() {
  const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR + '/')('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  async function visitor(): Promise<SheetCharts> {
    const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 900 } });
    await context.route('**/*', (route: any) =>
      route.request().resourceType() === 'image' ? route.abort() : route.continue(),
    );
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.setDefaultNavigationTimeout(10000);
    const seen: HistoryRequest[] = [];
    page.on('request', (r: any) => {
      const u = new URL(r.url());
      if (u.pathname !== '/api/prices/history') return;
      const p = u.searchParams;
      seen.push({
        item: p.get('item'),
        quality: p.get('quality'),
        scale: p.get('scale'),
        city: p.get('city'),
        from: Date.parse(p.get('from') ?? ''),
        to: Date.parse(p.get('to') ?? ''),
      });
    });
    const tid = (id: string) => page.getByTestId(id);
    const chart = () => tid('market-history-chart');
    const lines = () =>
      chart()
        .locator('svg path')
        .evaluateAll(
          (els: Element[]) =>
            els.filter((e) => {
              const box = (e as SVGGraphicsElement).getBoundingClientRect();
              const st = getComputedStyle(e);
              const shown = st.display !== 'none' && st.visibility !== 'hidden' && box.width + box.height > 0;
              return shown && ((e.getAttribute('d') ?? '').match(/L/gi) ?? []).length > 2;
            }).length,
        ) as Promise<number>;
    return {
      open: async (path) => {
        await page.goto(baseUrl() + path);
        await chart().waitFor();
      },
      failHistory: () =>
        context.route('**/api/prices/history*', (route: any) =>
          route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({ code: 'db_unavailable', message: 'The database is unavailable.' }),
          }),
        ),
      path: () => {
        const u = new URL(page.url());
        return u.pathname + u.search;
      },
      waitForPath: (path) => page.waitForURL((u: URL) => u.pathname + u.search === path),
      requests: () => [...seen],
      waitForRequestWithScale: async (scale) => {
        const deadline = Date.now() + 5000;
        while (!seen.some((r) => r.scale === scale)) {
          if (Date.now() > deadline) throw new Error(`no history request with scale=${scale}`);
          await page.waitForTimeout(50);
        }
      },
      waitForSettled: async () => {
        await page.waitForFunction(() => {
          const el = document.querySelector('[data-testid="market-history-chart"]');
          if (!el) return false;
          const drawn = [...el.querySelectorAll('svg path')].some(
            (p) => ((p.getAttribute('d') ?? '').match(/L/gi) ?? []).length > 2,
          );
          return drawn || ((el as HTMLElement).innerText ?? '').trim() !== '';
        });
      },
      lineCount: lines,
      barCount: () =>
        chart()
          .locator('svg rect')
          .evaluateAll(
            (els: Element[]) =>
              els.filter((e) => {
                const b = (e as SVGGraphicsElement).getBoundingClientRect();
                return b.width > 0 && b.height > 0;
              }).length,
          ) as Promise<number>,
      legend: async () =>
        ((await chart().getByRole('button').allInnerTexts()) as string[]).map((t) => t.replace(/\s+/g, ' ').trim()),
      clickLegend: (city) => chart().getByRole('button', { name: city, exact: true }).click(),
      tableRows: () =>
        chart()
          .locator('table')
          .first()
          .locator('tbody tr')
          .evaluateAll((rows: Element[]) =>
            rows.map((r) => [...r.querySelectorAll('td,th')].map((c) => (c.textContent ?? '').replace(/\s+/g, ' ').trim())),
          ) as Promise<string[][]>,
      tableHeaders: () =>
        chart()
          .locator('table')
          .first()
          .locator('th')
          .evaluateAll((els: Element[]) => els.map((c) => (c.textContent ?? '').replace(/\s+/g, ' ').trim())) as Promise<string[]>,
      chartText: async () => ((await chart().innerText()) as string).replace(/\s+/g, ' ').trim(),
      priceRowCount: () => tid('market-price-table').getByTestId('market-price-row').count(),
      choosePeriod: async (v) => void (await tid('market-period-select').selectOption(v)),
      chooseScale: async (v) => void (await tid('market-scale-select').selectOption(v)),
      clickLangSwitch: () => tid('header-lang-switch').click(),
      close: () => context.close(),
    };
  }
  return { visitor, close: () => browser.close() };
}
