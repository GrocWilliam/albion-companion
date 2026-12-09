// Keyboard-only actions and reads on the Armory pages (#148). Actions and reads only: the expected values stay in the
// frozen tests.
import { launchBrowser, type Browser } from '../../support/browser.ts';
import { startApp, type App } from '../../support/app.ts';
import { seedE2e, type SeedResult } from '../../support/seed.ts';
import { tabWalk, inVisualOrder, type TabEntry } from '../../support/keyboard.ts';
import { startTestDb, type TestDb } from '../../../scripts/test-db.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type P = any;
export type Kb = { db: TestDb; app: App; browser: Browser; seed: SeedResult };

export async function startKb(): Promise<Kb> {
  const db = await startTestDb();
  const seed = await seedE2e(db.url);
  const app = await startApp({ databaseUrl: db.url });
  return { db, app, browser: await launchBrowser(), seed };
}

export async function stopKb(k: Partial<Kb>) {
  await k.browser?.close();
  await k.app?.stop();
  await k.db?.stop();
}

/** A page at 1280x800 with short timeouts; `saved` fills ac.savedBuilds before load. */
export async function openPage(
  k: Kb,
  path: string,
  waitFor: string,
  saved?: { slug: string; name: string }[],
): Promise<{ page: P; close: () => Promise<void> }> {
  const context = await k.browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'en-US' });
  const page = (await context.newPage()) as P;
  page.setDefaultTimeout(5000);
  page.setDefaultNavigationTimeout(10000);
  if (saved) await page.addInitScript((v: string) => localStorage.setItem('ac.savedBuilds', v), JSON.stringify(saved));
  await page.goto(k.app.baseUrl + path);
  await page.getByTestId(waitFor).first().waitFor();
  await page.waitForSelector('body[data-hydrated="true"]', { state: 'attached' });
  return { page, close: () => context.close() };
}

export const seededSaved = (seed: SeedResult) => seed.buildSlugs.map((slug, i) => ({ slug, name: `Build ${i + 1}` }));

/** Path + query of the current URL, percent-decoded. */
export const where = (page: P): string => {
  const u = new URL(page.url());
  return decodeURIComponent(u.pathname + u.search);
};

export const focusTestId = (page: P, testid: string) => page.getByTestId(testid).first().focus();
export const focusSaveButton = (page: P) => page.getByTestId('build-save').locator('button').first().focus();
export const press = (page: P, key: string) => page.keyboard.press(key);
export const typeText = (page: P, text: string) => page.keyboard.type(text);

/** Focus in the slot search's text field. */
export const focusSearchField = (page: P) =>
  page.getByTestId('build-slot-search').locator('input[name="pq"]').focus();

export const waitPath = (page: P, test: (p: string) => boolean) =>
  page.waitForURL((u: URL) => test(decodeURIComponent(u.pathname + u.search)));

export const searchShown = (page: P) => page.getByTestId('build-slot-search').count().then((n: number) => n > 0);
// 20 s, not the 5 s page default: on a loaded CI box the client-side navigation after Enter took over 5 s (CLAUDE.md
// pitfall: e2e actions need a generous timeout). The waits still fail, just later.
const SLOW_WAIT = { timeout: 20000 };
export const waitSearchGone = (page: P) =>
  page.getByTestId('build-slot-search').waitFor({ state: 'detached', ...SLOW_WAIT });
export const waitSearchShown = (page: P) => page.getByTestId('build-slot-search').waitFor(SLOW_WAIT);
export const waitResults = (page: P) => page.getByTestId('build-search-result').first().waitFor(SLOW_WAIT);

/** data-testid of the focused element ('' if none). */
export const focusedTestId = (page: P): Promise<string> =>
  page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? '');

/** True when the focus is on the text field (name=pq) inside the slot search. */
export const focusInSearchField = (page: P): Promise<boolean> =>
  page.evaluate(() => {
    const el = document.activeElement;
    return !!el && el.getAttribute('name') === 'pq' && !!el.closest('[data-testid="build-slot-search"]');
  });

/** Tab until a `build-search-result` is focused (max presses); true when reached. */
export async function tabToFirstResult(page: P, max = 40): Promise<boolean> {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    if ((await focusedTestId(page)) === 'build-search-result') return true;
  }
  return false;
}

/** Number of visible, enabled, tabbable links, buttons, inputs (not hidden) and selects on the page. */
export const tabbableCount = (page: P): Promise<number> =>
  page.evaluate(() => {
    const els = Array.from(
      document.querySelectorAll<HTMLElement>('a[href], button, input:not([type="hidden"]), select'),
    );
    return els.filter((e) => {
      if ((e as HTMLButtonElement).disabled || e.tabIndex < 0) return false;
      return e.checkVisibility({ checkVisibilityCSS: true } as never);
    }).length;
  });

export type Walk = { entries: TabEntry[]; expected: number; order: ReturnType<typeof inVisualOrder> };

/** Walks the page with Tab and reports what was reached, what the page has, and the first order break. */
export async function walk(page: P): Promise<Walk> {
  const expected = await tabbableCount(page);
  const entries = await tabWalk(page, expected + 20);
  return { entries, expected, order: inVisualOrder(entries) };
}

export const reached = (w: Walk, testid: string) => w.entries.some((e) => e.testid === testid);
export const withoutRing = (w: Walk) => w.entries.filter((e) => !e.ring).map((e) => `${e.tag}[${e.testid}] ${e.text}`);
