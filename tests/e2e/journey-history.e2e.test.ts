// docs/prd.md journey 2 (Trade Routes): search an item, open its sheet, change the period and the step, read a price
// with its age. Runs on the built app with a seedE2e database; every request outside 127.0.0.1 is aborted.
import { afterAll, beforeAll, expect, test as bunTest } from 'bun:test';
import { existsSync } from 'node:fs';
import { startTestDb, type TestDb } from '../../scripts/test-db';
import { startApp, type App } from '../support/app';
import { launchBrowser, type Browser } from '../support/browser';
import { COLLECTOR_BIN, seedE2e } from '../support/seed';

// A tree without collector/go.mod builds no collector, so there is nothing to seed with: skip then.
const hasCollector = existsSync(COLLECTOR_BIN);
const test = hasCollector ? bunTest : bunTest.skip;

type Locator = {
  click: () => Promise<void>;
  fill: (value: string) => Promise<void>;
  selectOption: (value: string) => Promise<unknown>;
  innerText: () => Promise<string>;
  count: () => Promise<number>;
  first: () => Locator;
  nth: (i: number) => Locator;
  filter: (o: { hasText: string }) => Locator;
  getByTestId: (id: string) => Locator;
  getByRole: (role: string) => Locator;
  locator: (selector: string) => Locator;
  waitFor: () => Promise<void>;
};
type RoutePage = {
  route: (
    pattern: string | RegExp | ((url: URL) => boolean),
    handler: (route: { abort: () => Promise<void>; continue: () => Promise<void> }) => unknown,
  ) => Promise<void>;
  getByTestId: (id: string) => Locator;
  locator: (selector: string) => Locator;
  waitForFunction: (fn: string) => Promise<unknown>;
  waitForSelector: (selector: string, opts?: Record<string, unknown>) => Promise<unknown>;
};

let db: TestDb;
let app: App;
let browser: Browser;
let itemId = '';
let itemName = '';

beforeAll(async () => {
  if (!hasCollector) return;
  db = await startTestDb();
  itemId = (await seedE2e(db.url)).itemId;
  const [row] = await (
    await import('postgres')
  ).default(db.url)`select names->>'en' as en from items where item_id = ${itemId}`;
  itemName = row.en as string;
  app = await startApp({ databaseUrl: db.url });
  browser = await launchBrowser();
}, 240_000);

afterAll(async () => {
  await browser?.close();
  await app?.stop();
  await db?.stop();
}, 60_000);

const norm = (s: string) => s.replace(/[\s\u00a0\u202f]+/g, ' ').trim();

test('search, open the sheet, read prices and history, change period and step, switch to FR', async () => {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  try {
    const page = (await context.newPage()) as unknown as RoutePage & {
      url: () => string;
      setDefaultTimeout: (ms: number) => void;
      waitForURL: (m: (u: URL) => boolean) => Promise<void>;
      goto: (u: string) => Promise<unknown>;
    };
    page.setDefaultTimeout(20_000);
    // Item icons point at render.albiononline.com: nothing but 127.0.0.1 may be reached.
    await page.route(
      (url) => !['127.0.0.1'].includes(url.hostname) && /^https?:$/.test(url.protocol),
      (route) => route.abort(),
    );
    const path = () => {
      const u = new URL(page.url());
      return u.pathname + u.search;
    };
    const waitPath = (p: string) => page.waitForURL((u) => u.pathname + u.search === p);
    const hydrated = () => page.waitForSelector('body[data-hydrated="true"]', { state: 'attached', timeout: 20_000 });
    const lines = async () => {
      await page.waitForFunction(`[...document.querySelectorAll('[data-testid="market-history-chart"] svg path')]
        .some((p) => ((p.getAttribute('d') ?? '').match(/L/gi) ?? []).length > 2)`);
      return page.getByTestId('market-history-chart').locator('svg path').count();
    };
    const row = (city: string) =>
      page.getByTestId('market-price-table').getByTestId('market-price-row').filter({ hasText: city }).first();
    const age = async (city: string) => norm(await row(city).getByTestId('market-price-age').first().innerText());

    await page.goto(`${app.baseUrl}/en/market`);
    await hydrated();
    await page.getByTestId('market-search-input').fill('bag');
    await page.getByTestId('market-search-submit').click();
    await waitPath('/en/market?q=bag');
    const result = page.getByTestId('market-result-row').filter({ hasText: itemName }).first();
    await result.waitFor();

    await result.getByRole('link').first().click();
    await waitPath(`/en/market/${itemId}`);
    expect(norm(await page.getByTestId('item-name').innerText())).toBe(itemName);

    await page.getByTestId('market-price-row').first().waitFor();
    expect(await page.getByTestId('market-price-row').count()).toBe(8);
    expect(await age('Martlock')).toBe('1 h ago');
    expect(norm(await row('Martlock').innerText())).toMatch(/\d[\d,]*\d/);
    expect(await row('Black Market').locator('[aria-label="Stale"]').count()).toBeGreaterThanOrEqual(1);
    expect(await age('Black Market')).toMatch(/^(1 d|30 h) ago$/);

    expect(await lines()).toBeGreaterThanOrEqual(1);
    expect(
      await page.getByTestId('market-history-chart').locator('table').first().locator('tbody tr').count(),
    ).toBeGreaterThanOrEqual(1);

    await page.getByTestId('market-period-select').selectOption('24h');
    await waitPath(`/en/market/${itemId}?period=24h`);
    expect(await lines()).toBeGreaterThanOrEqual(1);

    await page.getByTestId('market-scale-select').selectOption('1');
    await waitPath(`/en/market/${itemId}?period=24h&scale=1`);
    expect(await lines()).toBeGreaterThanOrEqual(1);

    await page.getByTestId('header-lang-switch').click();
    await waitPath(`/fr/market/${itemId}?period=24h&scale=1`);
    expect(path()).toBe(`/fr/market/${itemId}?period=24h&scale=1`);
    expect(await age('Martlock')).toBe('il y a 1 h');
  } finally {
    await context.close();
  }
}, 120_000);
