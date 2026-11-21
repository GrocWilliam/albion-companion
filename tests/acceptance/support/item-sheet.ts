// The item sheet page (/<lang>/market/<itemId>): HTTP reads on the server-rendered HTML and a browser visitor.
// Actions and reads only: the expected values stay in the frozen tests.
import { createRequire } from 'node:module';
import { baseUrl } from './app.ts';
import { getPage, hasTestId, textOf, visibleText, type Page } from './layout.ts';
import type { Sql } from './db.ts';

export type RecipeResourceView = { href: string | null; text: string };

const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&#0*39;/g, "'").replace(/&quot;/g, '"');
const strip = (s: string) =>
  decode(s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ')).replace(/\s+/g, ' ').trim();

/** GET /<lang>/market/<id> */
export const openItemSheet = (lang: string, id: string): Promise<Page> =>
  getPage(`/${lang}/market/${encodeURIComponent(id)}`);

export const sheetName = (page: Page) => textOf(page, 'item-name');
export const sheetTier = (page: Page) => textOf(page, 'item-tier');
export const sheetEnchantment = (page: Page) => textOf(page, 'item-enchantment');
export const sheetText = (page: Page) => visibleText(page);
export const showsNoRecipe = (page: Page) => hasTestId(page, 'item-no-recipe');
export const showsErrorPage = (page: Page) => hasTestId(page, 'error-page');
export const errorStatus = (page: Page) => textOf(page, 'error-status');
export const showsHeaderAndFooter = (page: Page) => hasTestId(page, 'header-logo') && hasTestId(page, 'footer-disclaimer');

/** Whether an `<img>` with exactly this src is in the page. */
export function showsImage(page: Page, src: string): boolean {
  return [...page.html.matchAll(/<img\b[^>]*>/gi)].some(
    (m) => decode(/\ssrc=["']([^"']*)["']/.exec(m[0])?.[1] ?? '') === src,
  );
}

/** The recipe resources of the page, in order: link target and text. */
export function recipeResources(page: Page): RecipeResourceView[] {
  const out: RecipeResourceView[] = [];
  const re = /<([a-zA-Z0-9]+)\b[^>]*\sdata-testid=["']item-recipe-resource["'][^>]*>/g;
  for (const open of page.html.matchAll(re)) {
    const rest = page.html.slice(open.index!);
    const close = rest.search(new RegExp(`</${open[1]}>`, 'i'));
    const html = close === -1 ? rest : rest.slice(0, close);
    out.push({ href: decode(/<a\b[^>]*\shref=["']([^"']*)["']/.exec(html)?.[1] ?? '') || null, text: strip(html) });
  }
  return out;
}

/** The recipes of an item as the item API gives them, flattened in order: resource id, name (lang) and count. */
export async function expectedResources(
  getSheet: (id: string, query?: string) => Promise<{ body: any }>,
  id: string,
  lang: 'en' | 'fr',
): Promise<{ id: string; name: string; count: number }[]> {
  const { body } = await getSheet(id, `lang=${lang}`);
  return (body?.recipes ?? []).flatMap((r: any) => r.resources);
}

/** Item ids of the database, sorted, the first `n`. */
export async function someItemIds(sql: Sql, n: number): Promise<string[]> {
  const rows = await sql`select item_id from items order by item_id limit ${n}`;
  return rows.map((r) => r.item_id as string);
}

export type Browsing = {
  openMarket: (lang: string) => Promise<void>;
  openSheet: (lang: string, id: string) => Promise<void>;
  path: () => string;
  clickFirstRecipeResource: () => Promise<void>;
  waitForPath: (path: string) => Promise<void>;
  shownName: () => Promise<string>;
  recentItems: () => Promise<string[] | null>;
  close: () => Promise<void>;
};

/** One browser per test file. Image requests are aborted: tests never reach the network. */
export async function startBrowsingBrowser() {
  const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR + '/')('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  async function visitor(): Promise<Browsing> {
    const context = await browser.newContext({ locale: 'en-US' });
    await context.route('**/*', (route: any) =>
      route.request().resourceType() === 'image' ? route.abort() : route.continue(),
    );
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.setDefaultNavigationTimeout(10000);
    const tid = (id: string) => page.getByTestId(id);
    const read = () => page.evaluate(() => localStorage.getItem('ac.recentItems'));
    return {
      openMarket: async (lang) => void (await page.goto(`${baseUrl()}/${lang}/market`)),
      openSheet: async (lang, id) => {
        await page.goto(`${baseUrl()}/${lang}/market/${encodeURIComponent(id)}`);
        await tid('item-name').first().waitFor();
        // addRecent runs on mount: wait until the id is stored (condition, not a sleep).
        await page.waitForFunction(
          (i: string) => (localStorage.getItem('ac.recentItems') ?? '').includes(JSON.stringify(i)),
          id,
        );
      },
      path: () => {
        const u = new URL(page.url());
        return u.pathname + u.search;
      },
      clickFirstRecipeResource: () =>
        page
          .locator('a[data-testid="item-recipe-resource"], [data-testid="item-recipe-resource"] a')
          .first()
          .click(),
      waitForPath: (path) => page.waitForURL((u: URL) => decodeURIComponent(u.pathname) + u.search === path),
      shownName: async () => (await tid('item-name').first().innerText()).trim(),
      recentItems: async () => {
        const raw = await read();
        return raw === null ? null : JSON.parse(raw);
      },
      close: () => context.close(),
    };
  }
  return { visitor, close: () => browser.close() };
}
