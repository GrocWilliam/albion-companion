// The home page (/<lang>): HTTP reads on the server-rendered HTML, imports recorded in data_runs, and a browser
// visitor for the recently viewed items. Actions and reads only: the expected values stay in the frozen tests.
import { createRequire } from 'node:module';
import { baseUrl } from './app.ts';
import { getPage, visibleText, type Page } from './layout.ts';
import { insertRow, type Sql } from './db.ts';

export const openHome = (lang: string): Promise<Page> => getPage(`/${lang}`);
export const homeText = (page: Page) => visibleText(page);

const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&#0*39;/g, "'").replace(/&quot;/g, '"');

/** The link target of a module card (the card itself or the first link inside it); null when absent. */
export function cardLink(page: Page, card: 'armory' | 'market' | 'forge'): string | null {
  const open = new RegExp(`<([a-zA-Z0-9]+)\\b[^>]*\\sdata-testid=["']home-card-${card}["'][^>]*>`).exec(page.html);
  if (!open) return null;
  const own = /\shref=["']([^"']*)["']/.exec(open[0]);
  if (own) return decode(own[1]);
  const rest = page.html.slice(open.index + open[0].length);
  const close = rest.search(new RegExp(`</${open[1]}>`, 'i'));
  const inner = close === -1 ? rest : rest.slice(0, close);
  const a = /<a\b[^>]*\shref=["']([^"']*)["']/i.exec(inner);
  return a ? decode(a[1]) : null;
}

/** The text of the element with this data-testid (null when absent). */
export function homeElementText(page: Page, testid: string): string | null {
  const open = new RegExp(`<([a-zA-Z0-9]+)\\b[^>]*\\sdata-testid=["']${testid}["'][^>]*>`).exec(page.html);
  if (!open) return null;
  const rest = page.html.slice(open.index + open[0].length);
  const close = rest.search(new RegExp(`</${open[1]}>`, 'i'));
  return visibleText({ status: 200, html: close === -1 ? rest : rest.slice(0, close) }).trim();
}

/** An import finished `ms` milliseconds ago, recorded as a data_runs row of kind `import`. */
export async function recordImportAgo(sql: Sql, ms: number): Promise<void> {
  const out = await insertRow(sql, 'data_runs', { kind: 'import', finished_at: new Date(Date.now() - ms), stats: {} });
  if (!out.ok) throw new Error(`could not record the import: ${out.message}`);
}
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export type HomeVisitor = {
  visitSheet: (id: string) => Promise<void>;
  openHome: (lang: string) => Promise<void>;
  /** Waits for the recent area to render, then returns the shown items: link target and label. */
  recentItems: () => Promise<{ href: string | null; text: string }[]>;
  emptyText: () => Promise<string | null>;
  close: () => Promise<void>;
};

/** One browser per test file. Image requests are aborted: tests never reach the network. */
export async function startHomeBrowser() {
  const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR + '/')('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  async function visitor(): Promise<HomeVisitor> {
    const context = await browser.newContext({ locale: 'en-US' });
    await context.route('**/*', (route: any) =>
      route.request().resourceType() === 'image' ? route.abort() : route.continue(),
    );
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.setDefaultNavigationTimeout(10000);
    const tid = (id: string) => page.getByTestId(id);
    const settled = () =>
      page.waitForFunction(
        () =>
          document.querySelector('[data-testid="home-recent-item"]') !== null ||
          document.querySelector('[data-testid="home-recent-empty"]') !== null,
      );
    return {
      visitSheet: async (id) => {
        await page.goto(`${baseUrl()}/en/market/${encodeURIComponent(id)}`);
        await tid('item-name').first().waitFor();
        await page.waitForFunction(
          (i: string) => (localStorage.getItem('ac.recentItems') ?? '').includes(JSON.stringify(i)),
          id,
        );
      },
      openHome: async (lang) => {
        await page.goto(`${baseUrl()}/${lang}`);
        await tid('home-recent-items').waitFor();
        await settled();
      },
      recentItems: async () => {
        await settled();
        return page.locator('[data-testid="home-recent-item"]').evaluateAll((els: Element[]) =>
          els.map((el) => {
            const a = el.tagName === 'A' ? el : el.querySelector('a');
            return { href: a?.getAttribute('href') ?? null, text: (el.textContent ?? '').replace(/\s+/g, ' ').trim() };
          }),
        );
      },
      emptyText: async () => {
        await settled();
        const n = await tid('home-recent-empty').count();
        return n ? (await tid('home-recent-empty').innerText()).trim() : null;
      },
      close: () => context.close(),
    };
  }
  return { visitor, close: () => browser.close() };
}
