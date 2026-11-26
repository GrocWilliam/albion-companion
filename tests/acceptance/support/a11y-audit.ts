// The accessibility audit (#145) seen from the acceptance tests: a seeded app, a browser per locale, pages opened and
// audited with the project's own runAxe. Actions and reads only: the expected values stay in the frozen tests.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestDb, type TestDb } from '../../../scripts/test-db.ts';
import { startApp, type App } from '../../support/app.ts';
import { launchBrowser, type Browser } from '../../support/browser.ts';
import { runAxe, formatViolations, type AxeViolation } from '../../support/a11y.ts';
import { PAGES, type PageEntry } from '../../support/pages.ts';
import { seedE2e, type SeedResult } from '../../support/seed.ts';

export type Lang = 'en' | 'fr';
export type AuditPage = {
  goto: (url: string) => Promise<unknown>;
  getByTestId: (id: string) => { waitFor: () => Promise<void> };
  waitForFunction: (fn: string) => Promise<unknown>;
  setDefaultTimeout: (ms: number) => void;
  setDefaultNavigationTimeout: (ms: number) => void;
  addScriptTag: (o: { path: string }) => Promise<unknown>;
  evaluate: <R, A>(fn: (arg: A) => R | Promise<R>, arg: A) => Promise<R>;
};
type Context = { newPage: () => Promise<unknown>; close: () => Promise<void> };

export type AuditStack = {
  seed: SeedResult;
  baseUrl: string;
  pages: PageEntry[];
  /** A fresh 1280×800 page in the locale (en-US / fr-FR), with short timeouts. */
  openPage: (lang: Lang) => Promise<{ page: AuditPage; close: () => Promise<void> }>;
  stop: () => Promise<void>;
};

export async function startAuditStack(): Promise<AuditStack> {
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
      pages: PAGES(seed),
      openPage: async (lang) => {
        const context = (await b.newContext({
          locale: lang === 'fr' ? 'fr-FR' : 'en-US',
          viewport: { width: 1280, height: 800 },
        })) as unknown as Context;
        const page = (await context.newPage()) as AuditPage;
        page.setDefaultTimeout(5000);
        page.setDefaultNavigationTimeout(10000);
        return { page, close: () => context.close() };
      },
      stop,
    };
  } catch (e) {
    await stop();
    throw e;
  }
}

/** Opens `path` (without the language prefix, e.g. `/market?q=bag`) and waits until the page is ready to audit. */
export async function openForAudit(
  stack: AuditStack,
  page: AuditPage,
  lang: Lang,
  path: string,
  waitFor: string[],
): Promise<void> {
  const url = `${stack.baseUrl}/${lang}${path === '/' ? '' : path}`;
  await page.goto(url);
  await page.waitForFunction(`document.body.dataset.hydrated === 'true'`);
  for (const id of waitFor) await page.getByTestId(id).waitFor();
  // The item sheet's history chart: loaded when the box is no longer busy and shows a chart or an empty state.
  if (path.startsWith(`/market/${stack.seed.itemId}`)) {
    await page.waitForFunction(`(() => {
      const c = document.querySelector('[data-testid="market-history-chart"]');
      return !!c && c.getAttribute('aria-busy') !== 'true' && !c.querySelector('[role="status"]') && c.children.length > 0;
    })()`);
  }
}

export async function audit(page: AuditPage): Promise<AxeViolation[]> {
  return runAxe(page);
}

export const describeViolations = formatViolations;

/** The pages of docs/ui.md by name (see tests/support/pages.ts). */
export function pageNamed(stack: AuditStack, name: string): PageEntry {
  const p = stack.pages.find((e) => e.name === name);
  if (!p) throw new Error(`no page named ${name}`);
  return p;
}

/** The raw HTML of a page over HTTP. */
export async function fetchHtml(baseUrl: string, path: string): Promise<string> {
  const res = await fetch(baseUrl + path);
  return res.text();
}

export function htmlLang(html: string): string | null {
  return /<html\b[^>]*\blang=["']?([A-Za-z-]+)/i.exec(html)?.[1] ?? null;
}

export function titleOf(html: string): string {
  return (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '').replace(/\s+/g, ' ').trim();
}

/** The source of tests/e2e/a11y.e2e.test.ts ('' when it does not exist). */
export function readA11yE2e(): string {
  try {
    return readFileSync(join(import.meta.dir, '../../e2e/a11y.e2e.test.ts'), 'utf8');
  } catch {
    return '';
  }
}
