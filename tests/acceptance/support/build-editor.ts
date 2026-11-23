// The Armory editor (/<lang>/builds/new): reads on the server-rendered HTML and a browser visitor.
// Actions and reads only: the expected values stay in the frozen tests.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import type { Sql } from './db.ts';
import { ROOT } from './repo.ts';

export type Page = { status: number; html: string };

export const SLOT_NAMES = [
  'mainhand',
  'offhand',
  'head',
  'armor',
  'shoes',
  'cape',
  'bag',
  'mount',
  'food',
  'potion',
] as const;

const decode = (s: string) =>
  s
    .replace(/&#0*39;|&apos;|&#x27;/g, "'")
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&');

/** Whitespace (incl. U+00A0, U+202F) collapsed to single spaces. */
export const norm = (s: string): string => s.replace(/[\s  ]+/g, ' ').trim();
const strip = (html: string) =>
  norm(decode(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '').replace(/<[^>]+>/g, ' ')));

/** GET <base>/<lang>/builds/new?<query> on the europe server (no redirect following). */
export async function openEditor(base: string, lang: string, query = ''): Promise<Page> {
  const res = await fetch(`${base.replace(/\/$/, '')}/${lang}/builds/new${query ? '?' + query : ''}`, {
    headers: { cookie: 'server=europe' },
    redirect: 'manual',
    signal: AbortSignal.timeout(20_000),
  });
  return { status: res.status, html: await res.text() };
}

export type El = { tag: string; open: string; attrs: Record<string, string>; inner: string };
const VOID = new Set(['input', 'img', 'br', 'hr', 'meta', 'link', 'source', 'area', 'col', 'wbr']);

function attrsOf(open: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const m of open.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"|([\w:-]+)\s*=\s*'([^']*)'/g))
    attrs[m[1] ?? m[3]] = decode(m[2] ?? m[4]);
  for (const m of open.matchAll(/\s([\w:-]+)(?=[\s/>])(?!\s*=)/g)) if (!(m[1] in attrs)) attrs[m[1]] = '';
  return attrs;
}

/** Every element with this data-testid (balanced on its tag name), in document order. */
export function elements(html: string, testid: string): El[] {
  const out: El[] = [];
  const re = new RegExp(`<([a-zA-Z][a-zA-Z0-9]*)\\b[^>]*\\sdata-testid=["']${testid}["'][^>]*>`, 'g');
  for (const m of html.matchAll(re)) {
    const tag = m[1].toLowerCase();
    const start = m.index! + m[0].length;
    let inner = '';
    if (!VOID.has(tag)) {
      const tok = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
      tok.lastIndex = start;
      let depth = 1;
      let end = html.length;
      for (let t = tok.exec(html); t; t = tok.exec(html)) {
        depth += t[1] ? -1 : 1;
        if (depth === 0) {
          end = t.index;
          break;
        }
      }
      inner = html.slice(start, end);
    }
    out.push({ tag, open: m[0], attrs: attrsOf(m[0]), inner });
  }
  return out;
}
const one = (page: Page, testid: string): El | null => elements(page.html, testid)[0] ?? null;
const hrefIn = (el: El): string | null =>
  el.attrs.href ?? (/<a\b[^>]*\shref=["']([^"']*)["']/.exec(el.inner)?.[1] ?? null);
const decodedHref = (el: El): string | null => {
  const h = hrefIn(el);
  return h === null ? null : decode(h);
};

export const hasTestId = (page: Page, testid: string): boolean => one(page, testid) !== null;
export const countOf = (page: Page, testid: string): number => elements(page.html, testid).length;
/** Text of the element with this data-testid, whitespace normalised (null when absent). */
export const textOf = (page: Page, testid: string): string | null => {
  const el = one(page, testid);
  return el ? strip(el.inner) : null;
};
/** The visible text of the page (scripts removed), whitespace normalised. */
export const pageText = (page: Page): string => strip(page.html);
export const htmlLang = (page: Page): string | null =>
  /<html\b[^>]*\slang=["']?([^"'\s>]+)/i.exec(page.html)?.[1] ?? null;

// ---- slots ----
export const slotShown = (page: Page, slot: string) => hasTestId(page, `build-slot-${slot}`);
export const slotText = (page: Page, slot: string) => textOf(page, `build-slot-${slot}`);
/** The link of a slot (on the slot element or the first link inside it), entities decoded. */
export const slotHref = (page: Page, slot: string): string | null => {
  const el = one(page, `build-slot-${slot}`);
  return el ? decodedHref(el) : null;
};
/** A slot is disabled: marked disabled / aria-disabled, or not a link at all. */
export function slotDisabled(page: Page, slot: string): boolean {
  const el = one(page, `build-slot-${slot}`);
  if (!el) return false;
  const a = el.attrs;
  if ('disabled' in a || a['aria-disabled'] === 'true') return true;
  if (/\sdisabled(\s|=|>|\/)|aria-disabled=["']true["']/.test(el.inner)) return true;
  return hrefIn(el) === null;
}

// ---- quality selects ----
/** The selected value of each `build-quality-select`, in page order (null when none is selected). */
export function qualitySelections(page: Page): (string | null)[] {
  return elements(page.html, 'build-quality-select').map((el) => {
    for (const o of el.inner.matchAll(/<option\b([^>]*)>/g)) {
      if (/\sselected(\s|=|>|\/|$)/.test(o[1] + ' ')) return decode(/\svalue=["']([^"']*)["']/.exec(o[1])?.[1] ?? '');
    }
    return null;
  });
}

// ---- slot search ----
export const searchShown = (page: Page) => hasTestId(page, 'build-slot-search');
/** Every `build-search-result`: its text and link (entities decoded). */
export const searchResults = (page: Page): { text: string; href: string | null }[] =>
  elements(page.html, 'build-search-result').map((el) => ({ text: strip(el.inner), href: decodedHref(el) }));
/** The search panel shows an empty state (the shared EmptyState, or a `*-empty` element inside it). */
export function searchEmptyShown(page: Page): boolean {
  const el = one(page, 'build-slot-search');
  if (!el) return false;
  return /M24 4 40 12V28/.test(el.inner) || /data-testid=["'][\w-]*empty["']/.test(el.inner);
}
/** The result whose link fills `slot` with `itemId` (any quality). */
export const resultFor = (page: Page, slot: string, itemId: string) =>
  searchResults(page).find((r) => r.href !== null && paramOf(r.href, slot)?.split(':')[0] === itemId);
/** The item id a result link puts into `slot` (quality removed). */
export const itemOfResult = (href: string | null, slot: string): string | null =>
  href === null ? null : (paramOf(href, slot)?.split(':')[0] ?? null);

// ---- URLs ----
export const paramOf = (href: string, key: string): string | null => new URL(href, 'http://x.test').searchParams.get(key);
export const hasParam = (href: string, key: string): boolean => new URL(href, 'http://x.test').searchParams.has(key);

// ---- sheet ----
export const itemPowerText = (page: Page) => textOf(page, 'build-ip');
export const statRows = (page: Page): string[] => elements(page.html, 'build-stat-row').map((e) => strip(e.inner));
export const costText = (page: Page) => textOf(page, 'build-cost');
export const partialShown = (page: Page) => hasTestId(page, 'build-cost-partial');
/** Every `build-cost-item`: its text and whether it holds a `build-cost-excluded` flag. */
export const costItems = (page: Page): { text: string; excluded: boolean }[] =>
  elements(page.html, 'build-cost-item').map((el) => ({
    text: strip(el.inner),
    excluded: 'build-cost-excluded' === el.attrs['data-testid'] || /data-testid=["']build-cost-excluded["']/.test(el.inner),
  }));
export const offhandNote = (page: Page) => textOf(page, 'build-offhand-note');
export const errorPanelShown = (page: Page) => hasTestId(page, 'builds-error');

/** Number tokens in an English text ("12,000", "730"). */
export const numbersIn = (text: string | null): string[] => (text ?? '').match(/\d(?:[\d.,]*\d)?/g) ?? [];
/** A number as the page shows it in `lang` (Intl default), whitespace normalised. */
export const fmt = (lang: string, n: number): string => norm(new Intl.NumberFormat(lang).format(n));

// ---- data ----
export async function displayName(sql: Sql, itemId: string, lang: 'en' | 'fr'): Promise<string> {
  const rows = await sql`select names from items where item_id = ${itemId}`;
  const names = rows[0]?.names as { en: string; fr: string | null };
  return (lang === 'fr' ? names.fr : null) ?? names.en;
}
export async function itemFacts(sql: Sql, itemId: string): Promise<{ tier: number; slot: string | null } | null> {
  const r = (await sql`select tier, stats->>'slot' as slot from items where item_id = ${itemId}`)[0];
  return r ? { tier: r.tier as number, slot: (r.slot as string | null) ?? null } : null;
}

export const catalog = (lang: 'en' | 'fr'): Record<string, string> =>
  JSON.parse(readFileSync(`${ROOT}/messages/${lang}.json`, 'utf8'));
/** The French text of the `builds_*` message whose English text is `en` (null when none). */
export function frenchOf(en: string): string | null {
  const key = Object.entries(catalog('en')).find(([k, v]) => k.startsWith('builds_') && v === en)?.[0];
  return key ? (catalog('fr')[key] ?? null) : null;
}

// ---- browser ----
export type EditorVisitor = {
  open: (path: string) => Promise<void>;
  chooseQuality: (value: string) => Promise<void>;
  waitForParam: (key: string, value: string) => Promise<void>;
  param: (key: string) => string | null;
  waitForItemPower: (shown: string) => Promise<void>;
  itemPower: () => Promise<string>;
  close: () => Promise<void>;
};

/** One browser per test file. */
export async function startEditorBrowser(base: string) {
  const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR + '/')('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  async function visitor(): Promise<EditorVisitor> {
    const context = await browser.newContext({ locale: 'en-US' });
    await context.addCookies([{ name: 'server', value: 'europe', url: base }]);
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.setDefaultNavigationTimeout(10000);
    const tid = (id: string) => page.getByTestId(id);
    const hydrated = () => page.waitForSelector('body[data-hydrated="true"]', { state: 'attached' });
    return {
      open: async (p) => {
        await page.goto(base.replace(/\/$/, '') + p);
        await hydrated();
      },
      // The only filled slot's quality select.
      chooseQuality: async (value) => void (await tid('build-quality-select').selectOption(value)),
      waitForParam: (key, value) => page.waitForURL((u: URL) => u.searchParams.get(key) === value),
      param: (key) => new URL(page.url()).searchParams.get(key),
      waitForItemPower: (shown) =>
        page.waitForFunction(
          (want: string) =>
            (document.querySelector('[data-testid="build-ip"]')?.textContent ?? '').replace(/[\s  ]+/g, ' ').includes(want),
          shown,
        ),
      itemPower: async () => norm((await tid('build-ip').innerText()) as string),
      close: () => context.close(),
    };
  }
  return { visitor, close: () => browser.close() };
}
