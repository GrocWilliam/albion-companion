// The market search page (/<lang>/market): HTTP reads on the server-rendered HTML and a browser visitor.
// Actions and reads only: the expected values stay in the frozen tests.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { baseUrl } from './app.ts';
import { getPage, hasTestId, textOf, visibleText, type Page } from './layout.ts';
import { ROOT } from './repo.ts';

export type Row = { id: string; href: string | null; imgSrc: string | null; cells: string[]; text: string };

const strip = (s: string) =>
  s
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

/** GET /<lang>/market?<query> */
export const openMarket = (lang: string, query = ''): Promise<Page> => getPage(`/${lang}/market${query ? '?' + query : ''}`);

/** The result rows of the page, in order. The id is the last segment of the name link. */
export function resultRows(page: Page): Row[] {
  const parts = page.html.split(/<tr\b(?=[^>]*data-testid=["']market-result-row["'])/).slice(1);
  return parts.map((part) => {
    const html = part.slice(0, part.search(/<\/tr>/i) === -1 ? undefined : part.search(/<\/tr>/i));
    const href = /<a\b[^>]*\shref=["']([^"']*)["']/.exec(html)?.[1] ?? null;
    const imgSrc = /<img\b[^>]*\ssrc=["']([^"']*)["']/.exec(html)?.[1]?.replace(/&amp;/g, '&') ?? null;
    const cells = [...html.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => strip(c[1]));
    return { id: decodeURIComponent(href?.split('/').pop() ?? ''), href, imgSrc, cells, text: strip(html) };
  });
}
export const rowIds = (page: Page): string[] => resultRows(page).map((r) => r.id);
export const resultCount = (page: Page): string | null => textOf(page, 'market-result-count');
export const showsEmptyState = (page: Page): boolean => hasTestId(page, 'market-empty');
export const emptyText = (page: Page): string | null => textOf(page, 'market-empty');
export const pageText = (page: Page): string => visibleText(page);

/** The value of the selected option of a `<select>` with this test id (null when none is marked selected). */
export function selectedOption(page: Page, testid: string): string | null {
  const sel = new RegExp(`<select\\b[^>]*data-testid=["']${testid}["'][^>]*>([\\s\\S]*?)</select>`).exec(page.html);
  if (!sel) return null;
  for (const o of sel[1].matchAll(/<option\b([^>]*)>/g)) {
    if (/\sselected\b/.test(o[1])) return /\svalue=["']([^"']*)["']/.exec(o[1])?.[1] ?? '';
  }
  return null;
}

/** The label the page must use for a category id: glossary_category_<id> when the catalog has it, else the raw id. */
export function categoryLabel(lang: 'en' | 'fr', id: string): string {
  const messages = JSON.parse(readFileSync(`${ROOT}/messages/${lang}.json`, 'utf8')) as Record<string, string>;
  return messages[`glossary_category_${id}`] ?? id;
}

export type Shopper = {
  open: (path: string) => Promise<void>;
  path: () => string;
  type: (text: string) => Promise<void>;
  chooseTier: (value: string) => Promise<void>;
  submit: () => Promise<void>;
  clickLangSwitch: () => Promise<void>;
  waitForPath: (path: string) => Promise<void>;
  searchText: () => Promise<string>;
  shownTier: () => Promise<string>;
  resultIds: () => Promise<string[]>;
  resultNames: () => Promise<string[]>;
  bodyText: () => Promise<string>;
  navText: (testid: string) => Promise<string>;
  searchInputVisible: () => Promise<boolean>;
  resultsVisible: () => Promise<boolean>;
  horizontalOverflow: () => Promise<number>;
  close: () => Promise<void>;
};

/** One browser per test file. Image requests are aborted: tests never reach the network. */
export async function startShopperBrowser(width = 1280) {
  const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR + '/')('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  async function shopper(viewportWidth = width): Promise<Shopper> {
    const context = await browser.newContext({ locale: 'en-US', viewport: { width: viewportWidth, height: 800 } });
    await context.route('**/*', (route: any) =>
      route.request().resourceType() === 'image' ? route.abort() : route.continue(),
    );
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.setDefaultNavigationTimeout(10000);
    const tid = (id: string) => page.getByTestId(id);
    const rows = () => tid('market-results').getByTestId('market-result-row');
    return {
      open: async (path) => void (await page.goto(baseUrl() + path)),
      path: () => {
        const u = new URL(page.url());
        return u.pathname + u.search;
      },
      type: (text) => tid('market-search-input').fill(text),
      chooseTier: async (value) => void (await tid('market-filter-tier').selectOption(value)),
      submit: () => tid('market-search-submit').click(),
      clickLangSwitch: () => tid('header-lang-switch').click(),
      waitForPath: (path) => page.waitForURL((u: URL) => u.pathname + u.search === path),
      searchText: () => tid('market-search-input').inputValue(),
      shownTier: () => tid('market-filter-tier').inputValue(),
      resultIds: async () => {
        await rows().first().waitFor();
        const hrefs: (string | null)[] = await rows().evaluateAll((els: Element[]) =>
          els.map((e) => e.querySelector('a')?.getAttribute('href') ?? null),
        );
        return hrefs.map((h) => decodeURIComponent((h ?? '').split('/').pop() ?? ''));
      },
      resultNames: async () => {
        await rows().first().waitFor();
        return rows().evaluateAll((els: Element[]) => els.map((e) => e.querySelector('a')?.textContent?.trim() ?? ''));
      },
      bodyText: () => page.locator('body').innerText(),
      navText: async (id) => (await tid(id).innerText()).trim(),
      searchInputVisible: () => tid('market-search-input').isVisible(),
      resultsVisible: () => tid('market-results').isVisible(),
      horizontalOverflow: () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      close: () => context.close(),
    };
  }
  return { shopper, close: () => browser.close() };
}
