// The Trade Routes page (/<lang>/market/routes): server-rendered HTML reads and a browser visitor.
// Actions and reads only: the expected values stay in the frozen tests.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { getPage, hasTestId, hrefOf, textOf, visibleText, type Page } from './layout.ts';
import { catalogTexts } from './market-watchlist.ts';
import { ROOT } from './repo.ts';

/** GET <base>/<lang>/market/routes?<query> on a given app (default: BASE_URL). */
export const openRoutes = (lang: string, query = '', cookie?: string): Promise<Page> =>
  getPage(`/${lang}/market/routes${query ? '?' + query : ''}`, cookie);

/** GET /<lang>/market on the app. */
export const openMarketPage = (lang: string): Promise<Page> => getPage(`/${lang}/market`);

export { hasTestId, hrefOf, textOf, visibleText };

const strip = (s: string) =>
  s
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#0*39;|&apos;|&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

/** Whitespace (incl. U+00A0, U+202F) collapsed to single spaces. */
export const norm = (s: string): string => s.replace(/[\s  ]+/g, ' ').trim();

/** The text of each `routes-row`, normalized, in order. */
export function routeRows(page: Page): string[] {
  const parts = page.html.split(/<tr\b(?=[^>]*data-testid=["']routes-row["'])/).slice(1);
  return parts.map((part) => {
    const end = part.search(/<\/tr>/i);
    return norm(strip(end === -1 ? part : part.slice(0, end)));
  });
}

/** Number formatted as the page must show it for a locale. */
export const fmt = (lang: string, n: number): string => norm(new Intl.NumberFormat(lang).format(n));

/** Catalog texts (market_ keys) mentioning stale. */
export const staleTexts = (lang: 'en' | 'fr') => catalogTexts(lang, /stale/i);

export function messageValue(lang: 'en' | 'fr', key: string): string | undefined {
  return (JSON.parse(readFileSync(`${ROOT}/messages/${lang}.json`, 'utf8')) as Record<string, string>)[key];
}

export type RoutesVisitor = {
  open: (path: string) => Promise<void>;
  path: () => string;
  typeQuery: (text: string) => Promise<void>;
  submitForm: () => Promise<void>;
  clickLangSwitch: () => Promise<void>;
  waitForPath: (path: string) => Promise<void>;
  rowTexts: () => Promise<string[]>;
  close: () => Promise<void>;
};

/** One browser per test file. */
export async function startRoutesBrowser(baseUrl: string) {
  const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR + '/')('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  async function visitor(): Promise<RoutesVisitor> {
    const context = await browser.newContext({ locale: 'en-US' });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.setDefaultNavigationTimeout(10000);
    const tid = (id: string) => page.getByTestId(id);
    return {
      open: async (p) => void (await page.goto(baseUrl.replace(/\/$/, '') + p)),
      path: () => {
        const u = new URL(page.url());
        return u.pathname + u.search;
      },
      typeQuery: (text) => tid('routes-input').fill(text),
      // Enter in the text input submits the GET form (the submit button's test id is not part of the story).
      submitForm: () => tid('routes-input').press('Enter'),
      clickLangSwitch: () => tid('header-lang-switch').click(),
      waitForPath: (p) => page.waitForURL((u: URL) => u.pathname + u.search === p),
      rowTexts: async () => {
        await tid('routes-row').first().waitFor();
        const texts: string[] = await tid('routes-row').evaluateAll((els: Element[]) =>
          els.map((e) => e.textContent ?? ''),
        );
        return texts.map(norm);
      },
      close: () => context.close(),
    };
  }
  return { visitor, close: () => browser.close() };
}
