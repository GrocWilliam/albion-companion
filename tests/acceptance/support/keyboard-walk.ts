// Keyboard-only walks of the non-Armory pages (#149) on a seedE2e app. Actions and reads only: the expected values
// stay in the frozen tests.
import { startTestDb, type TestDb } from '../../../scripts/test-db.ts';
import { startApp, type App } from '../../support/app.ts';
import { launchBrowser, type Browser } from '../../support/browser.ts';
import { inVisualOrder, tabWalk, type TabEntry } from '../../support/keyboard.ts';
import { seedE2e, type SeedResult } from '../../support/seed.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type P = any;

export type KeyboardStack = {
  seed: SeedResult;
  baseUrl: string;
  open: () => Promise<{ page: P; close: () => Promise<void> }>;
  stop: () => Promise<void>;
};

export async function startKeyboardStack(): Promise<KeyboardStack> {
  const db: TestDb = await startTestDb();
  let app: App | undefined;
  let browser: Browser | undefined;
  const stop = async () => {
    await browser?.close();
    await app?.stop();
    await db.stop();
  };
  try {
    const seed = await seedE2e(db.url);
    app = await startApp({ databaseUrl: db.url });
    browser = await launchBrowser();
    const b = browser;
    const baseUrl = app.baseUrl;
    return {
      seed,
      baseUrl,
      open: async () => {
        const context = await b.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
        const page: P = await context.newPage();
        page.setDefaultTimeout(5000);
        page.setDefaultNavigationTimeout(10000);
        // Tests never call the network.
        await page.route((u: URL) => u.hostname !== '127.0.0.1', (r: { abort: () => Promise<void> }) => r.abort());
        return { page, close: () => context.close() };
      },
      stop,
    };
  } catch (e) {
    await stop();
    throw e;
  }
}

/** Opens a page (path with the /en prefix) and waits for hydration and the given test ids. */
export async function openPage(stack: KeyboardStack, page: P, path: string, waitFor: string[]): Promise<void> {
  await page.goto(stack.baseUrl + path);
  await page.waitForFunction(`document.body.dataset.hydrated === 'true'`);
  for (const id of waitFor) await page.getByTestId(id).first().waitFor();
}

/** Waits until the history chart of the item sheet is loaded (a chart or an empty state, not busy). */
export async function waitForHistoryChart(page: P): Promise<void> {
  await page.waitForFunction(`(() => {
    const c = document.querySelector('[data-testid="market-history-chart"]');
    return !!c && c.getAttribute('aria-busy') !== 'true' && !c.querySelector('[role="status"]') && c.children.length > 0;
  })()`);
}

export type Walk = {
  entries: TabEntry[];
  /** Interactive elements (visible, enabled link/button/input/select) that the walk never reached, by label. */
  missed: string[];
  /** Elements reached more than once or not in the page's interactive set. */
  extra: string[];
  unordered: [TabEntry, TabEntry] | null;
  noRing: string[];
  positiveTabindex: string[];
};

const label = (e: { tag: string; testid: string; text: string; href: string | null }) =>
  `${e.tag}[${e.testid}|${e.text.slice(0, 40)}|${e.href ?? ''}]`;

/** Walks the page with Tab and compares with the visible, enabled interactive elements of the DOM. */
export async function walk(page: P): Promise<Walk> {
  // Scroll back to the top so the walk starts at the visual start.
  await page.evaluate(() => window.scrollTo(0, 0));
  const entries = await tabWalk(page, 120);
  const dom: { tag: string; testid: string; text: string; href: string | null }[] = await page.evaluate(() => {
    const out: { tag: string; testid: string; text: string; href: string | null }[] = [];
    for (const el of document.querySelectorAll('a[href], button, input, select')) {
      const e = el as HTMLInputElement;
      if (e.disabled || (el.tagName === 'INPUT' && e.type === 'hidden')) continue;
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (s.visibility === 'hidden' || s.display === 'none' || r.width === 0 || r.height === 0) continue;
      if (el.closest('[inert],[hidden]')) continue;
      out.push({
        tag: el.tagName.toLowerCase(),
        testid: el.getAttribute('data-testid') ?? '',
        text: (el.textContent ?? '').trim(),
        href: el.getAttribute('href'),
      });
    }
    return out;
  });
  const positiveTabindex: string[] = await page.evaluate(() =>
    [...document.querySelectorAll('[tabindex]')]
      .filter((el) => Number(el.getAttribute('tabindex')) > 0)
      .map((el) => el.tagName.toLowerCase() + '[' + (el.getAttribute('data-testid') ?? '') + ']'),
  );
  const count = (list: { tag: string; testid: string; text: string; href: string | null }[]) => {
    const m = new Map<string, number>();
    for (const e of list) m.set(label(e), (m.get(label(e)) ?? 0) + 1);
    return m;
  };
  const want = count(dom);
  const got = count(entries);
  const missed: string[] = [];
  const extra: string[] = [];
  for (const [k, n] of want) if ((got.get(k) ?? 0) < n) missed.push(k);
  // A scrollable region may be a tab stop (axe wants it focusable); only links, buttons, inputs and selects count.
  for (const [k, n] of got) if (n > (want.get(k) ?? 0) && /^(a|button|input|select)\[/.test(k)) extra.push(k);
  return {
    entries,
    missed,
    extra,
    unordered: inVisualOrder(entries) as [TabEntry, TabEntry] | null,
    noRing: entries.filter((e) => !e.ring).map(label),
    positiveTabindex,
  };
}

/** The walk rule as a list of problems (empty = holds). */
export function walkProblems(w: Walk): string[] {
  const out: string[] = [];
  if (w.entries.length === 0) out.push('nothing was reached with Tab');
  for (const m of w.missed) out.push(`not reached: ${m}`);
  for (const m of w.extra) out.push(`reached twice or unexpected: ${m}`);
  if (w.unordered) out.push(`out of visual order: ${label(w.unordered[0])} then ${label(w.unordered[1])}`);
  for (const m of w.noRing) out.push(`no ember focus ring: ${m}`);
  for (const m of w.positiveTabindex) out.push(`positive tabindex: ${m}`);
  return out;
}

export const testids = (w: Walk) => w.entries.map((e) => e.testid);

/** Focuses the nth element of the test id (0-based) so the next key goes to it. */
export async function focusTestId(page: P, id: string, nth = 0): Promise<void> {
  await page.getByTestId(id).nth(nth).focus();
}

/** Focuses the first enabled element with the test id. */
export async function focusFirstEnabled(page: P, id: string): Promise<void> {
  const ok = await page.evaluate(
    (id: string) => {
      const el = [...document.querySelectorAll(`[data-testid="${id}"]`)].find(
        (e) => !(e as HTMLButtonElement).disabled,
      ) as HTMLElement | undefined;
      el?.focus();
      return !!el;
    },
    id,
  );
  if (!ok) throw new Error(`no enabled ${id}`);
}

export const press = (page: P, key: string) => page.keyboard.press(key);
export const type = (page: P, text: string) => page.keyboard.type(text);
export const count = (page: P, id: string): Promise<number> => page.getByTestId(id).count();
export const activeTestId = (page: P): Promise<string> =>
  page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? '');
export const isChecked = (page: P, id: string): Promise<boolean> => page.getByTestId(id).isChecked();
export const urlOf = (page: P): URL => new URL(page.url());
export const attr = (page: P, id: string, name: string): Promise<string | null> =>
  page.getByTestId(id).first().getAttribute(name);
export const inputValue = (page: P, id: string): Promise<string> => page.getByTestId(id).inputValue();
export const fillFocused = async (page: P, id: string, text: string) => {
  await page.getByTestId(id).focus();
  await page.keyboard.press('Control+A');
  await page.keyboard.type(text);
};

/** Number of series lines of a chart: its <path>s with more than 2 "L". */
export function seriesLines(page: P, chartId: string): Promise<number> {
  return page.evaluate(
    (id: string) =>
      [...(document.querySelector(`[data-testid="${id}"]`)?.querySelectorAll('path') ?? [])].filter(
        (p) => (p.getAttribute('d')?.match(/L/g) ?? []).length > 2,
      ).length,
    chartId,
  );
}

/** The legend buttons of a chart (the buttons of its role=group). */
export function legendCount(page: P, chartId: string): Promise<number> {
  return page.evaluate(
    (id: string) => document.querySelector(`[data-testid="${id}"]`)?.querySelectorAll('[role="group"] button').length ?? 0,
    chartId,
  );
}

/** Focuses a legend button of the chart (0-based). */
export async function focusLegend(page: P, chartId: string, nth: number): Promise<void> {
  await page.evaluate(
    ({ id, nth }: { id: string; nth: number }) =>
      (
        document.querySelectorAll(`[data-testid="${id}"] [role="group"] button`)[nth] as HTMLElement | undefined
      )?.focus(),
    { id: chartId, nth },
  );
}

/** Legend buttons of the chart reached by a walk: reads the entries inside the chart's group. */
export async function legendReached(page: P, chartId: string, w: Walk): Promise<{ total: number; reached: number }> {
  const labels: string[] = await page.evaluate(
    (id: string) =>
      [...(document.querySelector(`[data-testid="${id}"]`)?.querySelectorAll('[role="group"] button') ?? [])].map((b) =>
        (b.textContent ?? '').trim(),
      ),
    chartId,
  );
  const reached = labels.filter((l) => w.entries.some((e) => e.tag === 'button' && e.text === l)).length;
  return { total: labels.length, reached };
}

export const pressedStates = (page: P, chartId: string): Promise<string[]> =>
  page.evaluate(
    (id: string) =>
      [...(document.querySelector(`[data-testid="${id}"]`)?.querySelectorAll('[role="group"] button') ?? [])].map(
        (b) => b.getAttribute('aria-pressed') ?? '',
      ),
    chartId,
  );

/** Test id of the nth craft-tree-toggle whose href has the toggled id (`craft=` contains it). */
export async function focusTreeToggleOf(page: P, itemId: string): Promise<void> {
  const ok = await page.evaluate((id: string) => {
    const t = [...document.querySelectorAll('[data-testid="craft-tree-toggle"]')].find((a) => {
      const href = a.getAttribute('href') ?? '';
      const row = a.closest('li');
      return (row?.textContent ?? '').includes(id) || href.includes(id);
    }) as HTMLElement | undefined;
    t?.focus();
    return !!t;
  }, itemId);
  if (!ok) throw new Error(`no craft-tree-toggle for ${itemId}`);
}

/** The ranking column header link (by link text matching) and its th. */
export async function focusRankingHeaderLink(page: P, column: 'margin' | 'profit'): Promise<void> {
  const ok = await page.evaluate((c: string) => {
    const a = [...document.querySelectorAll('[data-testid="ranking-table"] th a')].find((x) =>
      (x.getAttribute('href') ?? '').includes(`sort=${c}`),
    ) as HTMLElement | undefined;
    a?.focus();
    return !!a;
  }, column);
  if (!ok) throw new Error(`no ranking header link for ${column}`);
}

export const marginHeaderAriaSort = (page: P): Promise<string | null> =>
  page.evaluate(() => {
    const a = [...document.querySelectorAll('[data-testid="ranking-table"] th a')].find((x) =>
      (x.getAttribute('href') ?? '').includes('sort=margin'),
    );
    return a?.closest('th')?.getAttribute('aria-sort') ?? null;
  });

/** Focuses the link of a home card (the test id is on the link itself or on a container holding it). */
export async function focusCardLink(page: P, id: string): Promise<void> {
  await page.evaluate((id: string) => {
    const el = document.querySelector(`[data-testid="${id}"]`);
    const a = el?.tagName === 'A' ? el : el?.querySelector('a');
    (a as HTMLElement | null)?.focus();
  }, id);
}
