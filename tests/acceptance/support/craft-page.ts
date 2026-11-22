// The Forge page (/<lang>/craft): HTTP reads on the server-rendered HTML, setup of "the page setup" and a browser
// visitor. Actions and reads only: the expected values stay in the frozen tests.
import { createRequire } from 'node:module';
import { baseUrl } from './app.ts';
import type { Sql } from './db.ts';
import { hasTestId, textOf, visibleText, type Page } from './layout.ts';
import { seedSnapshot } from './prices.ts';

export { hasTestId, textOf, visibleText, type Page };

const decode = (s: string) =>
  s
    .replace(/&#0*39;|&apos;|&#x27;/g, "'")
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&');

/** GET <base><path> (no redirect following): status and HTML. */
export async function fetchPage(base: string, path: string): Promise<Page> {
  const res = await fetch(base.replace(/\/$/, '') + path, { redirect: 'manual', signal: AbortSignal.timeout(20_000) });
  return { status: res.status, html: await res.text() };
}

/** GET /<lang>/craft?<query> on the main app (BASE_URL), or on `base`. */
export const openCraft = (lang: string, query = '', base: string = baseUrl()): Promise<Page> =>
  fetchPage(base, `/${lang}/craft${query ? '?' + query : ''}`);

/** The query of the story's main view. */
export const BAG_QUERY = 'item=T4_BAG&batches=10&craftCity=Martlock';

function tags(page: Page, pattern: string): { attrs: Record<string, string>; tag: string }[] {
  const out: { attrs: Record<string, string>; tag: string }[] = [];
  for (const m of page.html.matchAll(new RegExp(`<[a-zA-Z0-9]+\\b[^>]*\\b${pattern}[^>]*>`, 'g'))) {
    const attrs: Record<string, string> = {};
    for (const a of m[0].matchAll(/([\w:-]+)\s*=\s*"([^"]*)"|([\w:-]+)\s*=\s*'([^']*)'/g)) attrs[a[1] ?? a[3]] = decode(a[2] ?? a[4]);
    out.push({ attrs, tag: m[0] });
  }
  return out;
}
const byTestId = (page: Page, id: string) => tags(page, `data-testid=["']${id}["']`);

/** The `value` attribute of the input with this data-testid (null when absent). */
export const inputValue = (page: Page, testid: string): string | null => byTestId(page, testid)[0]?.attrs.value ?? null;

/** Whether the checkbox with this data-testid is checked (null when absent). */
export function isChecked(page: Page, testid: string): boolean | null {
  const t = byTestId(page, testid)[0];
  return t ? /\schecked(\s|=|>|\/)/.test(t.tag) : null;
}

function selectedIn(html: string): string | null {
  for (const o of html.matchAll(/<option\b([^>]*)>/g)) {
    if (/\sselected(\s|=|>|\/|$)/.test(o[1])) return decode(/\svalue=["']([^"']*)["']/.exec(o[1])?.[1] ?? '');
  }
  return null;
}
function selectHtml(page: Page, attr: string): string | null {
  const re = new RegExp(`<select\\b[^>]*\\b${attr}[^>]*>([\\s\\S]*?)</select>`);
  return re.exec(page.html)?.[1] ?? null;
}
/** The value of the selected option of the select with this data-testid (null when absent or none selected). */
export const selectedCity = (page: Page, testid: string): string | null => {
  const html = selectHtml(page, `data-testid=["']${testid}["']`);
  return html === null ? null : selectedIn(html);
};
/** The selected value of the strategy select named `buy` or `sell`. */
export const selectedStrategy = (page: Page, name: 'buy' | 'sell'): string | null => {
  const html = selectHtml(page, `name=["']${name}["']`);
  return html === null ? null : selectedIn(html);
};

/** Whole text of the first element with this data-testid, whitespace (incl. NBSP, U+202F) normalised. */
export const shown = (page: Page, testid: string): string | null => {
  const t = textOf(page, testid);
  return t === null ? null : t.replace(/[\s  ]+/g, ' ').trim();
};

/** The text of every element with this data-testid (e.g. craft-warning), whitespace normalised. */
export function allTexts(page: Page, testid: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`<([a-zA-Z0-9]+)\\b[^>]*\\bdata-testid=["']${testid}["'][^>]*>([\\s\\S]*?)</\\1>`, 'g');
  for (const m of page.html.matchAll(re)) {
    out.push(decode(m[2].replace(/<[^>]+>/g, ' ')).replace(/[\s  ]+/g, ' ').trim());
  }
  return out;
}

/** The hrefs of the links with data-testid craft-item-option. */
export const optionHrefs = (page: Page): string[] => byTestId(page, 'craft-item-option').map((t) => t.attrs.href ?? '');

/** Digits of a displayed number, every separator, sign and symbol removed. */
export const digitsOf = (text: string | null): string => (text ?? '').replace(/\D/g, '');

/** A number as the page shows it in `lang`: 2 decimals, locale grouping, whitespace normalised. */
export function formatted(value: number, lang: 'en' | 'fr'): string {
  return new Intl.NumberFormat(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    .format(value)
    .replace(/[\s  ]+/g, ' ');
}

/** `YYYY-MM-DD HH:mm UTC`. */
export const utcStamp = (d: Date): string => d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

/** The display name of an item in a language (fr falls back to en). */
export async function displayName(sql: Sql, itemId: string, lang: 'en' | 'fr'): Promise<string> {
  const rows = await sql`select names from items where item_id = ${itemId}`;
  const names = rows[0]?.names as { en: string; fr: string | null };
  return (lang === 'fr' ? names.fr : null) ?? names.en;
}

/** Whole seconds, `h` hours before now. */
export const secondsAgo = (h: number): Date => new Date(Math.floor((Date.now() - h * 3_600_000) / 1000) * 1000);

/** "The page setup" prices: Martlock, europe, quality 1: T4_CLOTH sell 100, T4_LEATHER sell 200, T4_BAG buy `bagBuy`. */
export async function seedPageSetup(sql: Sql, opts: { clothDate?: Date; bagBuy?: number } = {}): Promise<void> {
  await sql`truncate price_snapshots, price_history, watchlist`;
  const fresh = secondsAgo(1);
  const cloth = opts.clothDate ?? fresh;
  await seedSnapshot(sql, { itemId: 'T4_CLOTH', city: 'Martlock', sell: 100, sellDate: cloth, fetchedAt: cloth });
  await seedSnapshot(sql, { itemId: 'T4_LEATHER', city: 'Martlock', sell: 200, sellDate: fresh, fetchedAt: fresh });
  await seedSnapshot(sql, { itemId: 'T4_BAG', city: 'Martlock', buy: opts.bagBuy ?? 3000, buyDate: fresh, fetchedAt: fresh });
}

export type CraftVisitor = {
  open: (path: string) => Promise<void>;
  reload: () => Promise<void>;
  path: () => string;
  clickLangSwitch: () => Promise<void>;
  waitForPath: (path: string) => Promise<void>;
  waitForQuery: (part: string) => Promise<void>;
  typeItem: (text: string) => Promise<void>;
  setBatches: (n: string) => Promise<void>;
  pickCraftCity: (city: string) => Promise<void>;
  submit: () => Promise<void>;
  itemValue: () => Promise<string>;
  batchesValue: () => Promise<string>;
  craftCityValue: () => Promise<string>;
  profitText: () => Promise<string>;
  resultText: () => Promise<string>;
  resultVisible: () => Promise<boolean>;
  treeText: () => Promise<string>;
  clickToggleWithCraft: (craft: string | null) => Promise<void>;
  close: () => Promise<void>;
};

/** One browser per test file; `visitor()` opens a fresh context. */
export async function startCraftBrowser() {
  const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR + '/')('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  async function visitor(): Promise<CraftVisitor> {
    const context = await browser.newContext({ locale: 'en-US' });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.setDefaultNavigationTimeout(10000);
    const tid = (id: string) => page.getByTestId(id);
    const clean = (s: string) => s.replace(/[\s  ]+/g, ' ').trim();
    return {
      open: async (path) => {
        await page.goto(baseUrl() + path);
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
      clickLangSwitch: () => tid('header-lang-switch').click(),
      waitForPath: (path) => page.waitForURL((u: URL) => u.pathname + u.search === path),
      waitForQuery: (part) => page.waitForURL((u: URL) => u.search.includes(part)),
      typeItem: (text) => tid('craft-item-input').fill(text),
      setBatches: (n) => tid('craft-batches').fill(n),
      pickCraftCity: async (city) => void (await tid('craft-city-select').selectOption(city)),
      submit: () => tid('craft-item-input').press('Enter'),
      itemValue: () => tid('craft-item-input').inputValue(),
      batchesValue: () => tid('craft-batches').inputValue(),
      craftCityValue: () => tid('craft-city-select').inputValue(),
      profitText: async () => clean(await tid('craft-profit').innerText()),
      resultText: async () => clean(await tid('craft-result').innerText()),
      resultVisible: () => tid('craft-result').isVisible(),
      treeText: async () => clean(await tid('craft-tree').innerText()),
      clickToggleWithCraft: async (craft) => {
        const hrefs: string[] = await tid('craft-tree-toggle').evaluateAll((els: Element[]) => els.map((e) => e.getAttribute('href') ?? ''));
        const i = hrefs.findIndex((h) => new URL(h, 'http://x.test').searchParams.get('craft') === craft);
        if (i < 0) throw new Error(`no craft-tree-toggle with craft=${craft}: ${hrefs.join(' | ')}`);
        await tid('craft-tree-toggle').nth(i).click();
      },
      close: () => context.close(),
    };
  }
  return { visitor, close: () => browser.close() };
}

// ---- #89: crafting tree, shopping list, constants version ----

/** Ids of the resources of T4_LEATHER's variant-0 recipe in the imported fixture. */
export async function leatherResourceIds(sql: Sql): Promise<string[]> {
  const rows = await sql`select resources from recipes where item_id = 'T4_LEATHER' and variant = 0`;
  return (rows[0].resources as { item_id: string }[]).map((r) => r.item_id);
}

/** "The page setup" of #89: seedPageSetup + T4_CLOTH sell 90 in Lymhurst + a Martlock price for every resource of T4_LEATHER. */
export async function seedTreeSetup(sql: Sql, opts: { lymhurstCloth?: number } = {}): Promise<void> {
  await seedPageSetup(sql);
  const fresh = secondsAgo(1);
  await seedSnapshot(sql, {
    itemId: 'T4_CLOTH',
    city: 'Lymhurst',
    sell: opts.lymhurstCloth ?? 90,
    sellDate: fresh,
    fetchedAt: fresh,
  });
  for (const id of await leatherResourceIds(sql)) {
    await seedSnapshot(sql, { itemId: id, city: 'Martlock', sell: 10, sellDate: fresh, fetchedAt: fresh });
  }
}

/** Gives T4_CLOTH a recipe (the fixture has none), so that it becomes craftable; `removeClothRecipe` undoes it. */
export async function giveClothARecipe(sql: Sql): Promise<void> {
  await sql`insert into recipes (item_id, variant, resources, output_count)
    values ('T4_CLOTH', 0, ${sql.json([{ item_id: 'T4_HIDE', count: 2 }])}, 1) on conflict do nothing`;
}
export async function removeClothRecipe(sql: Sql): Promise<void> {
  await sql`delete from recipes where item_id = 'T4_CLOTH'`;
}

/** The sell_price_min_date of a seeded snapshot as the page shows it. */
export async function sellDateStamp(sql: Sql, itemId: string, city: string): Promise<string> {
  const rows = await sql`select sell_price_min_date as d from price_snapshots where item_id = ${itemId} and location_id = ${city}`;
  return utcStamp(rows[0].d as Date);
}

/** Whole text of the crafting tree, whitespace normalised ('' when absent). */
export const treeText = (page: Page): string => shown(page, 'craft-tree') ?? '';

/**
 * The text of one tree node of a flat tree: from the item's display name up to the next of `others` that follows it
 * (or the end). Tree nodes carry no test id of their own, so a node is read between two names.
 */
export function nodeText(tree: string, name: string, others: string[]): string {
  const start = tree.indexOf(name);
  if (start === -1) return '';
  const after = tree.slice(start + name.length);
  const ends = others.map((o) => after.indexOf(o)).filter((i) => i >= 0);
  return name + ' ' + (ends.length ? after.slice(0, Math.min(...ends)) : after);
}

/** The craft-tree-toggle links, as parsed URLs (parameters compared irrespective of order). */
export function toggleLinks(page: Page): URL[] {
  const re = /<a\b[^>]*\bdata-testid=["']craft-tree-toggle["'][^>]*>/g;
  const out: URL[] = [];
  for (const m of page.html.matchAll(re)) {
    const href = /\shref=["']([^"']*)["']/.exec(m[0])?.[1];
    if (href !== undefined) out.push(new URL(decode(href), 'http://x.test'));
  }
  return out;
}

/** The toggle links whose `craft` parameter is exactly `craft` (null = no `craft` parameter at all). */
export const togglesWithCraft = (page: Page, craft: string | null): URL[] =>
  toggleLinks(page).filter((u) => u.searchParams.get('craft') === craft);

/** The parameters of a URL except `craft`, as a sorted `k=v` list. */
export const otherParams = (u: URL): string[] =>
  [...u.searchParams.entries()].filter(([k]) => k !== 'craft').map(([k, v]) => `${k}=${v}`).sort();

const words = (s: string) => s.match(/\p{L}{2,}/gu) ?? [];

/** The text of the shopping-list row (`<tr>`) containing the display name, whitespace normalised; null when none. */
export function shoppingRow(page: Page, name: string): string | null {
  const list = /<[a-z]+\b[^>]*data-testid=["']craft-shopping-list["'][\s\S]*?(?=<\/table>)/.exec(page.html)?.[0] ?? '';
  for (const m of list.matchAll(/<tr\b[\s\S]*?<\/tr>/g)) {
    const text = decode(m[0].replace(/<[^>]+>/g, ' ')).replace(/[\s  ]+/g, ' ').trim();
    if (text.includes(name)) return text;
  }
  return null;
}

/**
 * The words that follow a city's name in a shopping-list row, up to the next other city name, minus "UTC": what the
 * row says about that city besides the numbers (a "cheapest" mark has words).
 */
export function wordsAfterCity(row: string, city: string, cities: string[]): string[] {
  const start = row.indexOf(city);
  if (start === -1) return [];
  const after = row.slice(start + city.length);
  const ends = cities.filter((c) => c !== city).map((c) => after.indexOf(c)).filter((i) => i >= 0);
  const seg = ends.length ? after.slice(0, Math.min(...ends)) : after;
  return words(seg).filter((w) => w !== 'UTC');
}
