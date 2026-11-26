// docs/prd.md success criteria with no other test (listed in docs/acceptance.md): AODP unavailable and EN → FR on
// every page. Built app on a seedE2e database; every request outside 127.0.0.1 is aborted.
import { afterAll, beforeAll, expect, test as bunTest } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { startTestDb, type TestDb } from '../../scripts/test-db';
import { startApp, type App } from '../support/app';
import { launchBrowser, type Browser } from '../support/browser';
import { PAGES } from '../support/pages';
import { COLLECTOR_BIN, seedE2e, type SeedResult } from '../support/seed';

const hasCollector = existsSync(COLLECTOR_BIN);
const test = hasCollector ? bunTest : bunTest.skip;

type Locator = {
  click: () => Promise<void>;
  count: () => Promise<number>;
  nth: (i: number) => Locator;
  first: () => Locator;
  innerText: () => Promise<string>;
  getByTestId: (id: string) => Locator;
  locator: (selector: string) => Locator;
  waitFor: () => Promise<void>;
};
type Page = {
  goto: (url: string) => Promise<{ status: () => number } | null>;
  url: () => string;
  route: (p: (url: URL) => boolean, h: (r: { abort: () => Promise<void> }) => unknown) => Promise<void>;
  setDefaultTimeout: (ms: number) => void;
  waitForURL: (m: (u: URL) => boolean) => Promise<void>;
  waitForSelector: (s: string, o?: Record<string, unknown>) => Promise<unknown>;
  getByTestId: (id: string) => Locator;
  locator: (selector: string) => Locator;
  evaluate: <T>(fn: () => T) => Promise<T>;
};

let db: TestDb;
let app: App;
let staleApp: App;
let browser: Browser;
let seed: SeedResult;

beforeAll(async () => {
  if (!hasCollector) return;
  db = await startTestDb();
  seed = await seedE2e(db.url);
  app = await startApp({ databaseUrl: db.url });
  // The collector cannot reach AODP for longer than STALE_AFTER_HOURS: the same data with a threshold shorter than
  // the age of every collected price.
  const before = process.env.STALE_AFTER_HOURS;
  process.env.STALE_AFTER_HOURS = '0.001';
  try {
    staleApp = await startApp({ databaseUrl: db.url });
  } finally {
    if (before === undefined) delete process.env.STALE_AFTER_HOURS;
    else process.env.STALE_AFTER_HOURS = before;
  }
  browser = await launchBrowser();
}, 240_000);

afterAll(async () => {
  await browser?.close();
  await app?.stop();
  await staleApp?.stop();
  await db?.stop();
}, 60_000);

const norm = (s: string) => s.replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const catalog = (lang: string) => JSON.parse(readFileSync(`messages/${lang}.json`, 'utf8')) as Record<string, unknown>;

async function open(base: string): Promise<Page> {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  const page = (await context.newPage()) as unknown as Page;
  page.setDefaultTimeout(20_000);
  await page.route(
    (url) => url.hostname !== new URL(base).hostname && /^https?:$/.test(url.protocol),
    (route) => route.abort(),
  );
  return page;
}

test('a price page with every price stale answers 200, marks each price Stale with its age and shows no error', async () => {
  const page = await open(staleApp.baseUrl);
  const res = await page.goto(`${staleApp.baseUrl}/en/market/${seed.itemId}`);
  await page.waitForSelector('body[data-hydrated="true"]', { state: 'attached' });
  expect(res?.status()).toBe(200);
  const label = catalog('en').market_price_stale as string;
  expect(label).toBe('Stale');
  const rows = page.getByTestId('market-price-table').getByTestId('market-price-row');
  await rows.first().waitFor();
  let withAge = 0;
  for (let i = 0; i < (await rows.count()); i++) {
    const row = rows.nth(i);
    if ((await row.getByTestId('market-price-age').count()) === 0) continue;
    withAge++;
    expect(norm(await row.getByTestId('market-price-age').first().innerText())).toMatch(/\d/);
    expect(await row.locator(`[aria-label="${label}"]`).count()).toBeGreaterThan(0);
  }
  expect(withAge).toBeGreaterThan(0);
  expect(await page.locator('[role="alert"], [data-testid*="error"]').count()).toBe(0);
}, 120_000);

test('each of the 12 pages keeps its query in French and shows no English-only catalog string', async () => {
  const en = catalog('en');
  const fr = catalog('fr');
  const frValues = new Set(
    Object.values(fr)
      .filter((v): v is string => typeof v === 'string')
      .map(norm),
  );
  const english = new Set<string>();
  for (const [k, v] of Object.entries(en)) {
    if (typeof v === 'string' && v !== fr[k] && !frValues.has(norm(v))) english.add(norm(v));
  }
  const pages = PAGES(seed);
  expect(pages).toHaveLength(12);
  for (const p of pages) {
    const page = await open(app.baseUrl);
    await page.goto(`${app.baseUrl}/en${p.path === '/' ? '' : p.path}`);
    await page.waitForSelector('body[data-hydrated="true"]', { state: 'attached' });
    await page.getByTestId(p.testid).first().waitFor();
    const search = () => new URL(page.url()).search;
    const before = search();
    await page.getByTestId('header-lang-switch').click();
    await page.waitForURL((u) => u.pathname === '/fr' || u.pathname.startsWith('/fr/'));
    await page.waitForSelector('body[data-hydrated="true"]', { state: 'attached' });
    await page.getByTestId(p.testid).first().waitFor();
    expect(search(), `${p.name}: same query`).toBe(before);
    const texts = await page.evaluate(() => {
      const out: string[] = [];
      for (const sel of ['header', 'main', 'footer']) {
        for (const root of Array.from(document.querySelectorAll(sel))) {
          const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
          for (let n = w.nextNode(); n; n = w.nextNode()) {
            const el = n.parentElement;
            if (!el || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName)) continue;
            const style = getComputedStyle(el);
            if (style.display === 'none' || style.visibility === 'hidden') continue;
            const t = (n.textContent ?? '').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
            if (t) out.push(t);
          }
        }
      }
      return out;
    });
    expect(
      texts.filter((t) => english.has(t)),
      `${p.name}: English strings left`,
    ).toEqual([]);
  }
}, 240_000);
