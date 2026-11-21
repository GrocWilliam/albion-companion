// The gold price page (/<lang>/market/gold): its server-rendered HTML (the chart's screen-reader table, the empty
// state, the title) and a browser visitor (chart lines, axis labels, period selector, gold link).
// Actions and reads only: the expected values stay in the frozen tests.
import { createRequire } from 'node:module';
import { baseUrl } from './app.ts';
import { getPage, visibleText, type Page } from './layout.ts';
import { catalogTexts } from './market-watchlist.ts';
import type { Sql } from './db.ts';

export const HOUR_MS = 3_600_000;

/** GET /<lang>/market/gold[?query], optionally with a cookie header (e.g. `server=west`). */
export const openGoldPage = (lang: string, query = '', cookie?: string): Promise<Page> =>
  getPage(`/${lang}/market/gold${query ? '?' + query : ''}`, cookie);

const strip = (s: string) =>
  s
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * The data rows (cells as text) of the screen-reader table of the chart with this data-testid: the first <table>
 * after the element's opening tag. Rows are those of <tbody> when present, else the rows holding a <td>.
 */
export function chartTableRows(page: Page, testid = 'market-gold-chart'): string[][] {
  const at = page.html.search(new RegExp(`data-testid=["']${testid}["']`));
  if (at === -1) return [];
  const rest = page.html.slice(at);
  const start = rest.search(/<table\b/i);
  if (start === -1) return [];
  const end = rest.slice(start).search(/<\/table>/i);
  let table = rest.slice(start, end === -1 ? undefined : start + end);
  const body = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i.exec(table);
  if (body) table = body[1];
  const rows = [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) => m[1]);
  return rows
    .filter((r) => body || /<td\b/i.test(r))
    .map((r) => [...r.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((c) => strip(c[1])));
}

/**
 * The number written in a text, digit-group separators (, . space U+00A0 U+202F ' before 3 digits) removed:
 * "4,012" → 4012, "4 012" → 4012, "4012.5" → 4012.5. NaN when there is none.
 */
export function numberIn(text: string): number {
  const ungrouped = text.replace(/(\d)[,.\s  '](?=\d{3}(?!\d))/g, '$1');
  const m = /\d+(\.\d+)?/.exec(ungrouped);
  return m ? Number(m[0]) : NaN;
}

/** The gold prices the table lists: for each row, the numbers of its cells that are one of `candidates`. */
export function listedPrices(rows: string[][], candidates: number[]): number[] {
  const set = new Set(candidates);
  return rows.flatMap((cells) => cells.map(numberIn).filter((n) => set.has(n)));
}

export const pageText = (page: Page): string => visibleText(page);

/** The text of the page's first <h1> (null when none). */
export function headingText(page: Page): string | null {
  const m = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(page.html);
  return m ? strip(m[1]) : null;
}

/** Catalog texts of the gold page's empty state: `market_` keys mentioning both gold and empty. */
export const goldEmptyTexts = (lang: 'en' | 'fr') => catalogTexts(lang, /gold.*empty|empty.*gold/i);
/** Catalog texts of `market_` keys mentioning gold (the page title is one of them). */
export const goldTexts = (lang: 'en' | 'fr') => catalogTexts(lang, /gold/i);

/** Inserts gold_prices rows (the collector is their only writer in production). */
export async function seedGoldRows(
  sql: Sql,
  rows: { ts: Date; price: number; server?: string }[],
): Promise<void> {
  for (const r of rows) await sql`insert into gold_prices (server, ts, price) values (${r.server ?? 'europe'}, ${r.ts}, ${r.price})`;
}

export type GoldViewer = {
  open: (path: string) => Promise<void>;
  path: () => string;
  waitForPath: (path: string) => Promise<void>;
  /** Picks a period (24h, 7d, 30d) in the period selector. */
  choosePeriod: (value: string) => Promise<void>;
  clickLangSwitch: () => Promise<void>;
  clickGoldLink: () => Promise<void>;
  /** Visible series lines of the gold chart: its SVG paths drawing a polyline (more than 2 `L` segments). */
  chartLineCount: () => Promise<number>;
  /** Texts of the visible SVG <text> labels of the gold chart. */
  chartLabels: () => Promise<string[]>;
  close: () => Promise<void>;
};

/** One browser per test file; each viewer has fresh cookies. */
export async function startGoldBrowser() {
  const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR + '/')('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  async function viewer(): Promise<GoldViewer> {
    const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
    await context.route('**/*', (route: any) =>
      route.request().resourceType() === 'image' ? route.abort() : route.continue(),
    );
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.setDefaultNavigationTimeout(10000);
    const tid = (id: string) => page.getByTestId(id);
    const chart = () => tid('market-gold-chart');
    return {
      open: async (path) => void (await page.goto(baseUrl() + path)),
      path: () => {
        const u = new URL(page.url());
        return u.pathname + u.search;
      },
      waitForPath: (path) => page.waitForURL((u: URL) => u.pathname + u.search === path),
      choosePeriod: async (value) => void (await tid('market-period-select').selectOption(value)),
      clickLangSwitch: () => tid('header-lang-switch').click(),
      clickGoldLink: () => tid('market-gold-link').click(),
      chartLineCount: async () => {
        await chart().locator('svg').first().waitFor();
        return chart()
          .locator('svg path')
          .evaluateAll(
            (els: Element[]) =>
              els.filter((e) => {
                const d = e.getAttribute('d') ?? '';
                const box = (e as SVGGraphicsElement).getBoundingClientRect();
                const style = getComputedStyle(e);
                const shown = style.display !== 'none' && style.visibility !== 'hidden' && box.width + box.height > 0;
                return shown && (d.match(/L/gi) ?? []).length > 2;
              }).length,
          );
      },
      chartLabels: async () => {
        await chart().locator('svg').first().waitFor();
        return chart()
          .locator('svg text')
          .evaluateAll((els: Element[]) =>
            els
              .filter((e) => getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden')
              .map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim()),
          );
      },
      close: () => context.close(),
    };
  }
  return { viewer, close: () => browser.close() };
}
