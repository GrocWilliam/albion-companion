// The watchlist panel and Track buttons of /<lang>/market: no-JS form posts over HTTP, a browser visitor, and the
// catalog messages. Actions and reads only: the expected values stay in the frozen tests.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { ROOT } from './repo.ts';
import { visibleText } from './layout.ts';

export type FormReply = { status: number; location: string | null; text: string };

/** A no-JS, same-origin form post: POST <base>/<lang>/market<query>?/<action> with the field itemId. */
export async function postAction(base: string, action: 'track' | 'untrack', itemId: string, lang = 'en', query = ''): Promise<FormReply> {
  const b = base.replace(/\/$/, '');
  const url = `${b}/${lang}/market?${query ? query + '&' : ''}/${action}`;
  const res = await fetch(url, {
    method: 'POST',
    redirect: 'manual',
    headers: { origin: b, 'content-type': 'application/x-www-form-urlencoded', accept: 'text/html' },
    body: new URLSearchParams({ itemId }).toString(),
  });
  const html = await res.text();
  return { status: res.status, location: res.headers.get('location'), text: visibleText({ status: res.status, html }) };
}

/** The values of the catalog messages of `lang` whose key matches `keyPattern` (the page must show one of them). */
export function catalogTexts(lang: 'en' | 'fr', keyPattern: RegExp): string[] {
  const messages = JSON.parse(readFileSync(`${ROOT}/messages/${lang}.json`, 'utf8')) as Record<string, string>;
  return Object.entries(messages)
    .filter(([k]) => k.startsWith('market_') && keyPattern.test(k))
    .map(([, v]) => v);
}
export const emptyWatchlistTexts = (lang: 'en' | 'fr') => catalogTexts(lang, /watchlist.*empty|empty.*watchlist/i);
export const rateLimitTexts = (lang: 'en' | 'fr') => catalogTexts(lang, /rate|limit/i);
export const unknownItemTexts = (lang: 'en' | 'fr') => catalogTexts(lang, /unknown/i);

export type Tracker = {
  open: (path: string) => Promise<void>;
  path: () => string;
  /** Clicks the Track button of the result row of this item and waits for it to be disabled. */
  track: (itemId: string) => Promise<void>;
  /** Clicks the remove button of the watchlist row of this item and waits for the row to go. */
  remove: (itemId: string) => Promise<void>;
  clickWatchlistName: (itemId: string) => Promise<void>;
  waitForPath: (path: string) => Promise<void>;
  panelText: () => Promise<string>;
  watchlistRowCount: () => Promise<number>;
  watchlistRowText: (itemId: string) => Promise<string>;
  watchlistRowHref: (itemId: string) => Promise<string | null>;
  trackButtonText: (itemId: string) => Promise<string>;
  trackButtonDisabled: (itemId: string) => Promise<boolean>;
  /** Waits until the watchlist panel has this many rows. */
  waitForRows: (n: number) => Promise<void>;
  close: () => Promise<void>;
};

/** One browser per test file. */
export async function startTrackerBrowser() {
  const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR + '/')('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  async function tracker(base: string): Promise<Tracker> {
    const context = await browser.newContext({ locale: 'en-US' });
    await context.route('**/*', (route: any) =>
      route.request().resourceType() === 'image' ? route.abort() : route.continue(),
    );
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.setDefaultNavigationTimeout(10000);
    const tid = (id: string) => page.getByTestId(id);
    const link = (itemId: string) => page.locator(`a[href$="/market/${itemId}"]`);
    const resultRow = (itemId: string) => tid('market-result-row').filter({ has: link(itemId) });
    const watchRow = (itemId: string) => tid('market-watchlist').getByTestId('market-watchlist-row').filter({ has: link(itemId) });
    const trackButton = (itemId: string) => resultRow(itemId).getByTestId('market-track-button');
    return {
      open: async (path) => void (await page.goto(base + path)),
      path: () => {
        const u = new URL(page.url());
        return u.pathname + u.search;
      },
      track: async (itemId) => {
        await trackButton(itemId).click();
        await page.waitForFunction((el: Element | null) => (el as HTMLButtonElement | null)?.disabled === true, await trackButton(itemId).elementHandle());
      },
      remove: async (itemId) => {
        await watchRow(itemId).getByRole('button').click();
        await watchRow(itemId).waitFor({ state: 'detached' });
      },
      clickWatchlistName: (itemId) => watchRow(itemId).locator('a').click(),
      waitForPath: (path) => page.waitForURL((u: URL) => u.pathname + u.search === path),
      panelText: async () => ((await tid('market-watchlist').innerText()) as string).replace(/\s+/g, ' ').trim(),
      watchlistRowCount: () => tid('market-watchlist').getByTestId('market-watchlist-row').count(),
      watchlistRowText: async (itemId) => ((await watchRow(itemId).innerText()) as string).replace(/\s+/g, ' ').trim(),
      watchlistRowHref: (itemId) => watchRow(itemId).locator('a').getAttribute('href'),
      trackButtonText: async (itemId) => ((await trackButton(itemId).innerText()) as string).replace(/\s+/g, ' ').trim(),
      trackButtonDisabled: (itemId) => trackButton(itemId).isDisabled(),
      waitForRows: async (n) => {
        await page.waitForFunction(
          (count: number) =>
            document.querySelectorAll('[data-testid="market-watchlist"] [data-testid="market-watchlist-row"]').length === count,
          n,
        );
      },
      close: () => context.close(),
    };
  }
  return { tracker, close: () => browser.close() };
}
