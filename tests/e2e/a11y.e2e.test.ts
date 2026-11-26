// Accessibility audit (axe, WCAG 2.1 A/AA, no rule disabled) of the shell and market pages in EN and FR on a seeded app.
// Later stories add their pages to PAGE_CASES.
import { afterAll, beforeAll, expect, test as bunTest } from 'bun:test';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { startTestDb, type TestDb } from '../../scripts/test-db';
import { startApp, type App } from '../support/app';
import { formatViolations, runAxe } from '../support/a11y';
import { launchBrowser, type Browser, type Page as BasePage } from '../support/browser';
import { PAGES } from '../support/pages';
import { COLLECTOR_BIN, seedE2e, type SeedResult } from '../support/seed';

const hasCollector = existsSync(COLLECTOR_BIN);
const test = hasCollector ? bunTest : bunTest.skip;

type AuditPage = {
  goto: (url: string) => Promise<unknown>;
  getByTestId: (id: string) => { waitFor: () => Promise<void> };
  waitForFunction: (fn: string) => Promise<unknown>;
  setDefaultTimeout: (ms: number) => void;
  route: (glob: string, handler: (route: Route) => Promise<void>) => Promise<void>;
  addScriptTag: (o: { path: string }) => Promise<unknown>;
  evaluate: <R, A>(fn: (arg: A) => R | Promise<R>, arg: A) => Promise<R>;
};
type Context = { newPage: () => Promise<unknown>; close: () => Promise<void> };

type Route = { request: () => { url: () => string }; abort: () => Promise<void>; continue: () => Promise<void> };
type CraftPage = Omit<BasePage, 'goto' | 'evaluate'> & {
  route: (glob: string, handler: (route: Route) => Promise<void>) => Promise<void>;
  waitForSelector: (selector: string, opts: { state: 'attached' }) => Promise<unknown>;
  addScriptTag: (options: { path: string }) => Promise<unknown>;
  evaluate: <R, A>(fn: (arg: A) => R | Promise<R>, arg: A) => Promise<R>;
  goto: (url: string) => Promise<{ status: () => number } | null>;
};

async function closedDatabaseUrl(): Promise<string> {
  const port = await new Promise<number>((resolve) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => resolve(port));
    });
  });
  return `postgres://postgres@127.0.0.1:${port}/none`;
}

let downApp: App;
let db: TestDb;
let app: App;
let browser: Browser;
let seed: SeedResult;

beforeAll(async () => {
  if (!hasCollector) return;
  db = await startTestDb();
  seed = await seedE2e(db.url);
  app = await startApp({ databaseUrl: db.url });
  downApp = await startApp({ databaseUrl: await closedDatabaseUrl() });
  browser = await launchBrowser();
}, 240_000);

afterAll(async () => {
  await browser?.close();
  await downApp?.stop();
  await app?.stop();
  await db?.stop();
}, 60_000);

type Case = { name: string; path: (s: SeedResult) => string; testids: (s: SeedResult) => string[]; item?: boolean };
const pageOf = (name: string) => (s: SeedResult) => PAGES(s).find((p) => p.name === name)!;
const PAGE_CASES: Case[] = [
  { name: 'home', path: (s) => pageOf('home')(s).path, testids: (s) => [pageOf('home')(s).testid] },
  { name: 'about', path: (s) => pageOf('about')(s).path, testids: (s) => [pageOf('about')(s).testid] },
  { name: 'market results', path: () => '/market?q=bag', testids: () => ['market-results', 'market-watchlist'] },
  { name: 'market empty', path: () => '/market?q=zzzz', testids: () => ['market-empty'] },
  { name: 'gold', path: (s) => pageOf('gold')(s).path, testids: (s) => [pageOf('gold')(s).testid] },
  { name: 'routes', path: (s) => pageOf('routes')(s).path, testids: (s) => [pageOf('routes')(s).testid] },
  { name: 'item', path: (s) => pageOf('item')(s).path, testids: (s) => [pageOf('item')(s).testid], item: true },
];

for (const lang of ['en', 'fr'] as const) {
  for (const c of PAGE_CASES) {
    if (c.name === 'market empty' && lang === 'fr') continue;
    test(`${c.name} has no axe violation in ${lang}`, async () => {
      const context = (await browser.newContext({
        locale: lang === 'fr' ? 'fr-FR' : 'en-US',
        viewport: { width: 1280, height: 800 },
      })) as unknown as Context;
      try {
        const page = (await context.newPage()) as AuditPage;
        page.setDefaultTimeout(20_000);
        await blockExternal(page);
        const path = c.path(seed);
        await page.goto(`${app.baseUrl}/${lang}${path === '/' ? '' : path}`);
        await page.waitForFunction(`document.body.dataset.hydrated === 'true'`);
        for (const id of c.testids(seed)) await page.getByTestId(id).waitFor();
        if (c.item) {
          await page.waitForFunction(`(() => {
            const el = document.querySelector('[data-testid="market-history-chart"]');
            return !!el && el.getAttribute('aria-busy') !== 'true' && !el.querySelector('[role="status"]') && el.children.length > 0;
          })()`);
        }
        const violations = await runAxe(page);
        expect(violations, formatViolations(violations)).toEqual([]);
      } finally {
        await context.close();
      }
    }, 60_000);
  }
}

// Item icons point at render.albiononline.com: tests never reach the network.
async function blockExternal(page: {
  route: (glob: string, handler: (route: Route) => Promise<void>) => Promise<void>;
}): Promise<void> {
  await page.route('**/*', (route) => {
    const u = new URL(route.request().url());
    return /^(https?|wss?):$/.test(u.protocol) && u.hostname !== '127.0.0.1' ? route.abort() : route.continue();
  });
}

async function audit(base: string, path: string, testid: string): Promise<string> {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  try {
    const page = (await context.newPage()) as unknown as CraftPage;
    page.setDefaultTimeout(20_000);
    await blockExternal(page);
    const response = await page.goto(base + path);
    if (response?.status() !== 200) return `status ${response?.status()} on ${path}`;
    await page.waitForSelector(`[data-testid="${testid}"]`, { state: 'attached' });
    await page.waitForSelector('body[data-hydrated="true"]', { state: 'attached' });
    return formatViolations(await runAxe(page));
  } finally {
    await context.close();
  }
}

const t = test;

for (const lang of ['en', 'fr']) {
  t(`/${lang}/craft form has no axe violation`, async () => {
    expect(await audit(app.baseUrl, `/${lang}/craft`, 'craft-item-input')).toBe('');
  });
  t(`/${lang}/craft result has no axe violation`, async () => {
    const path = `/${lang}/craft?item=${seed.craftItemId}&craftCity=Martlock&craft=${seed.intermediateId}`;
    expect(await audit(app.baseUrl, path, 'craft-constants-version')).toBe('');
  });
  t(`/${lang}/craft/ranking with a category has no axe violation`, async () => {
    const path = `/${lang}/craft/ranking?category=${seed.category}&craftCity=Martlock`;
    expect(await audit(app.baseUrl, path, 'ranking-table')).toBe('');
  });
}

t('/en/craft/ranking form has no axe violation', async () => {
  expect(await audit(app.baseUrl, '/en/craft/ranking', 'ranking-category-select')).toBe('');
});
t('/en/craft?item=bag candidates have no axe violation', async () => {
  expect(await audit(app.baseUrl, '/en/craft?item=bag', 'craft-item-option')).toBe('');
});
t('/en/craft?item=zzzz empty state has no axe violation', async () => {
  expect(await audit(app.baseUrl, '/en/craft?item=zzzz', 'craft-empty')).toBe('');
});
t('/en/craft with the database down has no axe violation', async () => {
  expect(await audit(downApp.baseUrl, '/en/craft?item=T4_BAG', 'craft-error')).toBe('');
});

for (const lang of ['en', 'fr']) {
  t(
    `axe finds no violation on the Armory pages in ${lang}`,
    async () => {
      const pages = [];
      for (const p of PAGES(seed)) if (p.path.startsWith('/builds')) pages.push(p);
      const [alpha, beta] = seed.buildSlugs;
      const extra = [
        { path: '/builds/new', testid: 'build-slot-mainhand' },
        { path: '/builds/new?pick=mainhand&pq=sword', testid: 'build-search-result' },
        { path: `/builds/${beta}`, testid: 'build-cost-partial' },
        { path: `/builds/compare?ids=${alpha}`, testid: 'compare-error' },
      ];
      const failures: string[] = [];
      for (const p of [...pages, ...extra]) {
        const v = await audit(app.baseUrl, `/${lang}${p.path}`, p.testid);
        if (v) failures.push(`/${lang}${p.path}\n${v}`);
      }
      expect(failures.join('\n')).toBe('');
    },
    180_000,
  );
}
