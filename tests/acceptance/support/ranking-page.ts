// The Forge ranking page (/<lang>/craft/ranking): reads on the server-rendered HTML and a browser visitor.
// Actions and reads only: the expected values stay in the frozen tests.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fetchPage, type Page } from './craft-page.ts';
import { hasTestId, textOf, visibleText } from './layout.ts';
import { ROOT } from './repo.ts';

export { hasTestId, textOf, visibleText, type Page };

const decode = (s: string) =>
  s
    .replace(/&#0*39;|&apos;|&#x27;/g, "'")
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&');

/** Whitespace (incl. U+00A0, U+202F) collapsed to single spaces. */
export const norm = (s: string): string => s.replace(/[\s  ]+/g, ' ').trim();
const strip = (s: string) => norm(decode(s.replace(/<[^>]+>/g, ' ')));

/** GET <base>/<lang>/craft/ranking?<query> (no redirect following). */
export const openRanking = (base: string, lang: string, query = ''): Promise<Page> =>
  fetchPage(base, `/${lang}/craft/ranking${query ? '?' + query : ''}`);

/** GET <base>/<lang>/craft?<query>. */
export const openForge = (base: string, lang: string, query: string): Promise<Page> =>
  fetchPage(base, `/${lang}/craft?${query}`);

/** A number as the page must show it in `lang` (Intl default digits), whitespace normalised. */
export const fmt = (lang: string, n: number): string => norm(new Intl.NumberFormat(lang).format(n));

function rowHtmls(page: Page): string[] {
  const parts = page.html.split(/<tr\b(?=[^>]*data-testid=["']ranking-row["'])/).slice(1);
  return parts.map((p) => {
    const end = p.search(/<\/tr>/i);
    return end === -1 ? p : p.slice(0, end);
  });
}

/** The text of each `ranking-row`, in order. */
export const rankingRows = (page: Page): string[] => rowHtmls(page).map(strip);

/** The href of the first link in each `ranking-row`, in order (entities decoded). */
export const rowLinks = (page: Page): string[] =>
  rowHtmls(page).map((h) => decode(/<a\b[^>]*\shref=["']([^"']*)["']/.exec(h)?.[1] ?? ''));

/** The hrefs of the links in the table header (before the first row). */
export function headerLinks(page: Page): string[] {
  const start = page.html.search(/data-testid=["']ranking-table["']/);
  if (start === -1) return [];
  let head = page.html.slice(start);
  const firstRow = head.search(/data-testid=["']ranking-row["']/);
  if (firstRow !== -1) head = head.slice(0, firstRow);
  return [...head.matchAll(/<a\b[^>]*\shref=["']([^"']*)["']/g)].map((m) => decode(m[1]));
}

/** The parameters of a (relative) URL as a sorted `k=v` list, `ignore`d keys removed. */
export function paramsOf(href: string, ignore: string[] = []): string[] {
  const u = new URL(href, 'http://x.test');
  return [...u.searchParams.entries()]
    .filter(([k]) => !ignore.includes(k))
    .map(([k, v]) => `${k}=${v}`)
    .sort();
}
export const pathOf = (href: string): string => new URL(href, 'http://x.test').pathname;

function selectInner(page: Page, testid: string): string | null {
  return new RegExp(`<select\\b[^>]*\\bdata-testid=["']${testid}["'][^>]*>([\\s\\S]*?)</select>`).exec(page.html)?.[1] ?? null;
}
/** The options of the select with this data-testid: value and label (null when the select is absent). */
export function selectOptions(page: Page, testid: string): { value: string; label: string; selected: boolean }[] | null {
  const inner = selectInner(page, testid);
  if (inner === null) return null;
  return [...inner.matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/g)].map((m) => ({
    value: decode(/\svalue=["']([^"']*)["']/.exec(m[1])?.[1] ?? strip(m[2])),
    label: strip(m[2]),
    selected: /\sselected(\s|=|>|\/|$)/.test(m[1] + ' '),
  }));
}
/** The value of the selected option of the select with this data-testid. */
export const selectedValue = (page: Page, testid: string): string | null =>
  selectOptions(page, testid)?.find((o) => o.selected)?.value ?? null;

/** Texts of the message catalog of `lang` whose key starts with `prefix` and matches `keyPattern`. */
export function catalogValues(lang: 'en' | 'fr', prefix: string, keyPattern: RegExp): string[] {
  const m = JSON.parse(readFileSync(`${ROOT}/messages/${lang}.json`, 'utf8')) as Record<string, string>;
  return Object.entries(m)
    .filter(([k]) => k.startsWith(prefix) && keyPattern.test(k))
    .map(([, v]) => v);
}
/** The short "stale" texts of the catalog (the stale badge); the long banner and warning sentences are excluded. */
export const staleTexts = (lang: 'en' | 'fr'): string[] => {
  const m = JSON.parse(readFileSync(`${ROOT}/messages/${lang}.json`, 'utf8')) as Record<string, string>;
  return Object.entries(m)
    .filter(([k]) => /stale/i.test(k) && !/banner|warning/i.test(k))
    .map(([, v]) => v);
};
/** The craft_ranking_ texts about a missing price. */
export const noPriceTexts = (lang: 'en' | 'fr'): string[] => catalogValues(lang, 'craft_ranking_', /price/i);
export const rankingTexts = (lang: 'en' | 'fr'): Record<string, string> =>
  Object.fromEntries(
    Object.entries(JSON.parse(readFileSync(`${ROOT}/messages/${lang}.json`, 'utf8')) as Record<string, string>).filter(([k]) =>
      k.startsWith('craft_ranking_'),
    ),
  );

export type RankingVisitor = {
  open: (path: string) => Promise<void>;
  reload: () => Promise<void>;
  path: () => string;
  htmlLang: () => Promise<string | null>;
  bodyText: () => Promise<string>;
  clickLangSwitch: () => Promise<void>;
  waitForPath: (path: string) => Promise<void>;
  waitForQuery: (part: string) => Promise<void>;
  chooseCategory: (v: string) => Promise<void>;
  chooseCity: (v: string) => Promise<void>;
  submitForm: () => Promise<void>;
  categoryValue: () => Promise<string>;
  cityValue: () => Promise<string>;
  sortValue: () => Promise<string>;
  rowTexts: () => Promise<string[]>;
  close: () => Promise<void>;
};

/** One browser per test file. */
export async function startRankingBrowser(baseUrl: string) {
  const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR + '/')('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  async function visitor(): Promise<RankingVisitor> {
    const context = await browser.newContext({ locale: 'en-US' });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.setDefaultNavigationTimeout(10000);
    const tid = (id: string) => page.getByTestId(id);
    return {
      open: async (p) => {
        await page.goto(baseUrl.replace(/\/$/, '') + p);
        await page.waitForLoadState('networkidle');
      },
      reload: async () => {
        await page.reload();
        await page.waitForLoadState('networkidle');
      },
      path: () => {
        const u = new URL(page.url());
        return u.pathname + u.search;
      },
      htmlLang: () => page.locator('html').getAttribute('lang'),
      bodyText: () => page.locator('body').innerText(),
      clickLangSwitch: () => tid('header-lang-switch').click(),
      waitForPath: (p) => page.waitForURL((u: URL) => u.pathname + u.search === p),
      waitForQuery: (part) => page.waitForURL((u: URL) => u.search.includes(part)),
      chooseCategory: async (v) => void (await tid('ranking-category-select').selectOption(v)),
      chooseCity: async (v) => void (await tid('ranking-city-select').selectOption(v)),
      // requestSubmit() fires the form's submit event, like the submit button does.
      submitForm: () => tid('ranking-category-select').evaluate((el: HTMLSelectElement) => el.form!.requestSubmit()),
      categoryValue: () => tid('ranking-category-select').inputValue(),
      cityValue: () => tid('ranking-city-select').inputValue(),
      sortValue: () => tid('ranking-sort-select').inputValue(),
      rowTexts: async () => {
        await tid('ranking-row').first().waitFor();
        const texts: string[] = await tid('ranking-row').evaluateAll((els: Element[]) => els.map((e) => e.textContent ?? ''));
        return texts.map(norm);
      },
      close: () => context.close(),
    };
  }
  return { visitor, close: () => browser.close() };
}
