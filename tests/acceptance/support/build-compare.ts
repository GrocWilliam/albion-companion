// The compare page /<lang>/builds/compare: reads on the server-rendered HTML and a browser visitor.
// Actions and reads only: the expected values stay in the frozen tests.
import { createRequire } from 'node:module';
import { saveBuild } from './builds-api.ts';
import { elements, hasTestId, norm, textOf, type Page } from './build-editor.ts';

type Slots = Record<string, { itemId: string; quality: number }>;

/** Saves a named build through POST /api/builds and returns its slug. */
export async function saveNamed(
  base: string,
  name: string,
  slots: Slots,
  server = 'europe',
): Promise<string> {
  const r = await saveBuild(base, { name, server, slots });
  if (r.status !== 201) throw new Error(`could not save the build: ${r.status} ${r.text}`);
  return r.body.slug as string;
}

/** GET <base>/<lang>/builds/compare?<query> (no redirect following). */
export async function openCompare(base: string, lang: string, query = ''): Promise<Page> {
  const res = await fetch(`${base.replace(/\/$/, '')}/${lang}/builds/compare${query ? '?' + query : ''}`, {
    headers: { cookie: 'server=europe' },
    redirect: 'manual',
    signal: AbortSignal.timeout(20_000),
  });
  return { status: res.status, html: await res.text() };
}

export const errorText = (page: Page) => textOf(page, 'compare-error');
export const dbErrorShown = (page: Page) => hasTestId(page, 'builds-error');
export const compareErrorShown = (page: Page) => hasTestId(page, 'compare-error');

export type Column = { text: string; href: string | null };
export function columns(page: Page): Column[] {
  return elements(page.html, 'compare-column').map((el) => {
    const h = el.attrs.href ?? /<a\b[^>]*\shref=["']([^"']*)["']/.exec(el.inner)?.[1] ?? null;
    return {
      text: norm(el.inner.replace(/<[^>]+>/g, ' ')),
      href: h === null ? null : h.replace(/&amp;/g, '&'),
    };
  });
}
/** Indexes of the columns whose text contains the "Reference" marker of the language. */
export const referenceColumns = (page: Page, marker: string): number[] =>
  columns(page).flatMap((c, i) => (c.text.includes(marker) ? [i] : []));

export type Cell = { text: string; diff: string | null; best: boolean };
export type Row = { label: string; cells: Cell[] };
/** The rows in page order; the cells are the last `n` cells of each row (n = number of columns). */
export function rows(page: Page): Row[] {
  const n = columns(page).length;
  return elements(page.html, 'compare-row').map((el) => {
    const cells = [...el.inner.matchAll(/<(td|th)\b[^>]*>[\s\S]*?<\/\1>/gi)].map((m) => m[0]);
    if (cells.length < n) throw new Error(`a compare-row has ${cells.length} cells for ${n} columns`);
    return {
      label: norm(el.inner.replace(/<[^>]+>/g, ' ')),
      cells: cells.slice(cells.length - n).map((html) => {
        const cellPage = { status: page.status, html };
        return {
          text: norm(html.replace(/<[^>]+>/g, ' ')),
          diff: textOf(cellPage, 'compare-diff'),
          best: hasTestId(cellPage, 'compare-best'),
        };
      }),
    };
  });
}
/** The row for a stat label (the row text starts with it). */
export const rowLabelled = (page: Page, label: string): Row | undefined =>
  rows(page).find((r) => r.label.startsWith(label));

/** Number of columns and its slug links: the slugs the column links point to. */
export const slugsOfColumns = (page: Page): (string | null)[] =>
  columns(page).map((c) => /\/builds\/([^/?#]+)/.exec(c.href ?? '')?.[1] ?? null);

// ---- browser ----
export async function startCompareBrowser(base: string) {
  const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR + '/')('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  async function visitor() {
    const context = await browser.newContext({ locale: 'en-US' });
    await context.addCookies([{ name: 'server', value: 'europe', url: base }]);
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.setDefaultNavigationTimeout(10000);
    const tid = (id: string) => page.getByTestId(id);
    const hydrated = () => page.waitForSelector('body[data-hydrated="true"]', { state: 'attached' });
    return {
      open: async (p: string) => {
        await page.goto(base.replace(/\/$/, '') + p);
        await hydrated();
      },
      clickLangSwitch: async () => {
        await hydrated();
        await tid('header-lang-switch').click();
      },
      waitForPath: (path: string) => page.waitForURL((u: URL) => u.pathname + u.search === path),
      path: () => {
        const u = new URL(page.url());
        return u.pathname + u.search;
      },
      referenceColumnTexts: async () =>
        (await tid('compare-column').evaluateAll((els: Element[]) => els.map((e) => e.textContent ?? ''))) as string[],
      /** For each compare-row: how many compare-best marks are visible, and whether each one has an icon and a border. */
      bestMarks: async () =>
        (await tid('compare-row').evaluateAll((rowEls: Element[]) =>
          rowEls.map((row) =>
            Array.from(row.querySelectorAll('[data-testid="compare-best"]')).map((el) => {
              const cell = el.closest('td,th') ?? el;
              const hasIcon =
                el.matches('svg') ||
                el.querySelector('svg,img') !== null ||
                cell.querySelector('svg,img') !== null;
              const bordered = [el, cell, el.parentElement].some(
                (e) => !!e && parseFloat(getComputedStyle(e).borderTopWidth) > 0 && getComputedStyle(e).borderTopStyle !== 'none',
              );
              const r = (el as HTMLElement).getBoundingClientRect();
              return { hasIcon, bordered, visible: r.width > 0 && r.height > 0 };
            }),
          ),
        )) as { hasIcon: boolean; bordered: boolean; visible: boolean }[][],
      waitForRows: () => tid('compare-row').first().waitFor(),
      close: () => context.close(),
    };
  }
  return { visitor, close: () => browser.close() };
}
