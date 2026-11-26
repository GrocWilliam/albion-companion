// The item price history journey (docs/prd.md journey 2) in a browser on the seeded app: search, open the sheet, read
// the price table, change the period and the step, switch the language. Actions and reads only: expected values stay
// in the frozen tests. The browser records every request it makes, to prove none leaves 127.0.0.1.
import { createRequire } from 'node:module';

export type Journey = {
  open: (path: string) => Promise<void>;
  /** Path + query of the current URL. */
  path: () => string;
  waitForPath: (path: string) => Promise<void>;
  search: (text: string) => Promise<void>;
  /** Texts of the `market-result-row`s (whitespace collapsed). */
  resultRows: () => Promise<string[]>;
  /** Opens the result whose row names `name`. */
  openResult: (name: string) => Promise<void>;
  itemName: () => Promise<string>;
  priceRowCount: () => Promise<number>;
  /** Text of the price row of a city (whitespace incl. NBSP/NNBSP normalized to one space). */
  priceRowText: (city: string) => Promise<string>;
  /** Text of the first `market-price-age` of the price row of a city. */
  priceAge: (city: string) => Promise<string>;
  /** Number of elements labelled `label` (the stale icon) in the price row of a city. */
  staleMarks: (city: string, label: string) => Promise<number>;
  /** Waits for the chart to draw a line (or show a message), then counts the series lines. */
  chartLines: () => Promise<number>;
  /** Rows of the chart's accessible table. */
  chartPoints: () => Promise<number>;
  /** The /api/prices/history requests made so far (their query strings). */
  historyRequests: () => string[];
  /** Waits until a history request with this query parameter value was made. */
  waitForHistoryRequest: (param: string, value: string) => Promise<void>;
  /** Waits until a history request spanning (to − from) about `hours` hours was made (±5 %). */
  waitForHistorySpan: (hours: number) => Promise<void>;
  choosePeriod: (value: string) => Promise<void>;
  chooseScale: (value: string) => Promise<void>;
  clickLangSwitch: () => Promise<void>;
  /** Hosts of every request the page made. */
  hosts: () => string[];
  close: () => Promise<void>;
};

export async function startJourneyBrowser(baseUrl: string) {
  const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR + '/')('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  async function visitor(): Promise<Journey> {
    const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.setDefaultNavigationTimeout(10000);
    const hosts = new Set<string>();
    const history: string[] = [];
    page.on('request', (r: any) => {
      const u = new URL(r.url());
      if (u.protocol === 'http:' || u.protocol === 'https:') hosts.add(u.hostname);
      if (u.pathname === '/api/prices/history') history.push(u.search);
    });
    const tid = (id: string) => page.getByTestId(id);
    const norm = (s: string) => s.replace(/[\s  ]+/g, ' ').trim();
    const hydrated = () => page.waitForSelector('body[data-hydrated="true"]', { state: 'attached', timeout: 10_000 });
    const row = (city: string) => tid('market-price-table').getByTestId('market-price-row').filter({ hasText: city });
    const chart = () => tid('market-history-chart');
    return {
      open: async (path) => {
        await page.goto(baseUrl + path);
        await hydrated();
      },
      path: () => {
        const u = new URL(page.url());
        return u.pathname + u.search;
      },
      waitForPath: (path) => page.waitForURL((u: URL) => u.pathname + u.search === path),
      search: async (text) => {
        await tid('market-search-input').fill(text);
        await tid('market-search-submit').click();
      },
      resultRows: async () => {
        await tid('market-result-row').first().waitFor();
        return ((await tid('market-result-row').allInnerTexts()) as string[]).map(norm);
      },
      openResult: async (name) => {
        await tid('market-result-row').filter({ hasText: name }).first().getByRole('link').first().click();
      },
      itemName: async () => norm(await tid('item-name').innerText()),
      priceRowCount: async () => {
        await tid('market-price-row').first().waitFor();
        return tid('market-price-row').count();
      },
      priceRowText: async (city) => norm(await row(city).first().innerText()),
      priceAge: async (city) => norm(await row(city).first().getByTestId('market-price-age').first().innerText()),
      staleMarks: (city, label) =>
        row(city)
          .first()
          .locator(`[aria-label="${label}"]`)
          .count(),
      chartLines: async () => {
        await page.waitForFunction(() => {
          const el = document.querySelector('[data-testid="market-history-chart"]');
          if (!el) return false;
          const drawn = [...el.querySelectorAll('svg path')].some(
            (p) => ((p.getAttribute('d') ?? '').match(/L/gi) ?? []).length > 2,
          );
          return drawn;
        });
        return chart()
          .locator('svg path')
          .evaluateAll(
            (els: Element[]) => els.filter((e) => ((e.getAttribute('d') ?? '').match(/L/gi) ?? []).length > 2).length,
          ) as Promise<number>;
      },
      chartPoints: () => chart().locator('table').first().locator('tbody tr').count(),
      historyRequests: () => [...history],
      waitForHistoryRequest: async (param, value) => {
        const deadline = Date.now() + 5000;
        while (!history.some((q) => new URLSearchParams(q).get(param) === value)) {
          if (Date.now() > deadline) throw new Error(`no history request with ${param}=${value}`);
          await new Promise((r) => setTimeout(r, 50));
        }
      },
      waitForHistorySpan: async (hours) => {
        const ok = () =>
          history.some((q) => {
            const p = new URLSearchParams(q);
            const span = (Date.parse(p.get('to') ?? '') - Date.parse(p.get('from') ?? '')) / 3_600_000;
            return Math.abs(span - hours) <= hours * 0.05;
          });
        const deadline = Date.now() + 5000;
        while (!ok()) {
          if (Date.now() > deadline) throw new Error(`no history request spanning ${hours} h`);
          await new Promise((r) => setTimeout(r, 50));
        }
      },
      choosePeriod: async (v) => void (await tid('market-period-select').selectOption(v)),
      chooseScale: async (v) => void (await tid('market-scale-select').selectOption(v)),
      clickLangSwitch: async () => {
        await hydrated();
        await tid('header-lang-switch').click();
      },
      hosts: () => [...hosts],
      close: () => context.close(),
    };
  }
  return { visitor, close: () => browser.close() };
}
