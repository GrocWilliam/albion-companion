// The price table, quality selector and Track button of the item sheet /<lang>/market/<itemId>: HTTP reads of the
// server-rendered HTML and a browser visitor. Actions and reads only: the expected values stay in the frozen tests.
import { createRequire } from 'node:module';
import { baseUrl } from './app.ts';
import { getPage, type Page } from './layout.ts';
import type { Sql } from './db.ts';
import { CITIES, seedSnapshot } from './prices.ts';

export const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);

/** The values seeded for the city number `i` (0-based, CITIES order) at a quality: distinct per city and quality. */
export const sellOf = (i: number, quality = 1) => 12_345 + i * 1_000 + quality * 100_000;
export const buyOf = (i: number, quality = 1) => 9_001 + i * 100 + quality * 100_000;

/** Seeds one snapshot per city (except `skip`) with these ages in minutes (fetch and both price dates). */
export async function seedCities(
  sql: Sql,
  o: { quality?: number; server?: string; ageMinutes?: number; ageByCity?: Record<string, number>; skip?: string[] } = {},
): Promise<void> {
  for (const [i, city] of CITIES.entries()) {
    if (o.skip?.includes(city)) continue;
    const when = minutesAgo(o.ageByCity?.[city] ?? o.ageMinutes ?? 12);
    await seedSnapshot(sql, {
      city,
      quality: o.quality ?? 1,
      server: o.server ?? 'europe',
      sell: sellOf(i, o.quality ?? 1),
      sellDate: when,
      buy: buyOf(i, o.quality ?? 1),
      buyDate: when,
      fetchedAt: when,
    });
  }
}

export const enNumber = (n: number) => new Intl.NumberFormat('en-US').format(n);

/** GET /<lang>/market/<id><query> (query with its `?`), optional cookie header. */
export const openSheetWithPrices = (lang: string, id: string, query = '', cookie?: string): Promise<Page> =>
  getPage(`/${lang}/market/${id}${query}`, cookie);

const strip = (s: string) =>
  s
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&#0*39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

/** Whether the price table is in the page. */
export const showsPriceTable = (page: Page) => /data-testid=["']market-price-table["']/.test(page.html);

/** The visible text of each `market-price-row`, in page order (whitespace collapsed; NBSP/NNBSP kept as spaces). */
export function priceRows(page: Page): string[] {
  const marker = /data-testid=["']market-price-row["']/g;
  const starts = [...page.html.matchAll(marker)].map((m) => m.index!);
  return starts.map((s, i) => {
    const end = i + 1 < starts.length ? starts[i + 1] : page.html.indexOf('</table>', s);
    const chunk = page.html.slice(s, end === -1 ? undefined : end).replace(/^[^<]*>/, '');
    return strip(chunk).replace(/[  ]/g, ' ');
  });
}

/** Normalizes a locale-formatted number text the same way as priceRows (separators become plain spaces). */
export const normSpaces = (s: string) => s.replace(/[  ]/g, ' ');

/** The texts of the `market-price-age` elements of a row text cannot be isolated from it: count a phrase instead. */
export const occurrences = (text: string, phrase: string) => text.split(phrase).length - 1;

/** The Stale count in the HTML of one row is read in the browser: see SheetBrowser. */
export type SheetBrowser = {
  open: (path: string) => Promise<void>;
  path: () => string;
  waitForPath: (path: string) => Promise<void>;
  /** Number of stale icons (accessible label `label`) inside the price row of this city. */
  staleIcons: (city: string, label: string) => Promise<number>;
  rowCount: () => Promise<number>;
  selectQuality: (q: number) => Promise<void>;
  shownQuality: () => Promise<string>;
  clickLangSwitch: () => Promise<void>;
  trackButtonText: () => Promise<string>;
  clickTrack: () => Promise<void>;
  waitForTrackButton: (text: string) => Promise<void>;
  close: () => Promise<void>;
};

/** One browser per test file; each visitor has clean cookies. */
export async function startSheetBrowser() {
  const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR + '/')('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  async function visitor(): Promise<SheetBrowser> {
    const context = await browser.newContext({ locale: 'en-US' });
    await context.route('**/*', (route: any) =>
      route.request().resourceType() === 'image' ? route.abort() : route.continue(),
    );
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.setDefaultNavigationTimeout(10000);
    const tid = (id: string) => page.getByTestId(id);
    const row = (city: string) => tid('market-price-table').getByTestId('market-price-row').filter({ hasText: city });
    const track = () => tid('market-track-button');
    return {
      open: async (path) => {
        await page.goto(baseUrl() + path);
        await tid('market-price-table').waitFor();
      },
      path: () => {
        const u = new URL(page.url());
        return u.pathname + u.search;
      },
      waitForPath: (path) => page.waitForURL((u: URL) => u.pathname + u.search === path),
      staleIcons: (city, label) =>
        row(city)
          .locator(`[aria-label="${label}"], [role="img"][title="${label}"]`)
          .count(),
      rowCount: () => tid('market-price-table').getByTestId('market-price-row').count(),
      selectQuality: async (q) => void (await tid('market-quality-select').selectOption(String(q))),
      shownQuality: () => tid('market-quality-select').inputValue(),
      clickLangSwitch: () => tid('header-lang-switch').click(),
      trackButtonText: async () => ((await track().innerText()) as string).replace(/\s+/g, ' ').trim(),
      clickTrack: () => track().click(),
      waitForTrackButton: async (text) => {
        await page.waitForFunction(
          (t: string) =>
            (document.querySelector('[data-testid="market-track-button"]')?.textContent ?? '').trim() === t,
          text,
        );
      },
      close: () => context.close(),
    };
  }
  return { visitor, close: () => browser.close() };
}
