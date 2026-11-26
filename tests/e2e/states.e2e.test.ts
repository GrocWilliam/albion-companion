// Empty and error states of /market, /craft and /builds/compare: visible and free of axe violations.
// Only 127.0.0.1 is contacted: other hosts (item icons) are aborted.
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { startTestDb, type TestDb } from '../../scripts/test-db';
import { startApp, type App } from '../support/app';
import { formatViolations, runAxe } from '../support/a11y';
import type { Page as BasePage } from '../support/browser';
import { launchBrowser, type Browser } from '../support/browser';
import { COLLECTOR_BIN, seedE2e } from '../support/seed';

// The harness's Page type is narrow: the real playwright page has these too.
type Route = { request: () => { url: () => string }; abort: () => Promise<void>; continue: () => Promise<void> };
type Page = Omit<BasePage, 'goto' | 'evaluate'> & {
  route: (glob: string, handler: (route: Route) => Promise<void>) => Promise<void>;
  waitForSelector: (selector: string, opts: { state: 'attached' | 'visible' }) => Promise<unknown>;
  addScriptTag: (options: { path: string }) => Promise<unknown>;
  evaluate: <R, A>(fn: (arg: A) => R | Promise<R>, arg: A) => Promise<R>;
  goto: (url: string) => Promise<{ status: () => number } | null>;
};
const HAS_COLLECTOR = existsSync(COLLECTOR_BIN);
let db: TestDb;
let app: App;
let downApp: App;
let browser: Browser;

async function closedDatabaseUrl(): Promise<string> {
  const port = await new Promise<number>((resolve) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => resolve(port));
    });
  });
  return `postgres://postgres@127.0.0.1:${port}/none`;
}

beforeAll(async () => {
  if (!HAS_COLLECTOR) return;
  db = await startTestDb();
  await seedE2e(db.url);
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

async function audit(base: string, path: string, testid: string): Promise<string> {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  try {
    const page = (await context.newPage()) as unknown as Page;
    page.setDefaultTimeout(20_000);
    await page.route('**/*', (route) => {
      const u = new URL(route.request().url());
      return /^(https?|wss?):$/.test(u.protocol) && u.hostname !== '127.0.0.1' ? route.abort() : route.continue();
    });
    const response = await page.goto(base + path);
    if (response?.status() !== 200) return `status ${response?.status()} on ${path}`;
    await page.waitForSelector(`[data-testid="${testid}"]`, { state: 'visible' });
    await page.waitForSelector('body[data-hydrated="true"]', { state: 'attached' });
    return formatViolations(await runAxe(page));
  } finally {
    await context.close();
  }
}

const t = HAS_COLLECTOR ? test : test.skip;

t('/en/market?q=zzzz shows market-empty', async () => {
  expect(await audit(app.baseUrl, '/en/market?q=zzzz', 'market-empty')).toBe('');
});
t('/en/market with the database down shows market-error', async () => {
  expect(await audit(downApp.baseUrl, '/en/market?q=bag', 'market-error')).toBe('');
});
t('/en/craft?item=zzzz shows craft-empty', async () => {
  expect(await audit(app.baseUrl, '/en/craft?item=zzzz', 'craft-empty')).toBe('');
});
t('/en/craft with the database down shows craft-error', async () => {
  expect(await audit(downApp.baseUrl, '/en/craft?item=T4_BAG', 'craft-error')).toBe('');
});
t('/en/builds/compare shows compare-empty', async () => {
  expect(await audit(app.baseUrl, '/en/builds/compare', 'compare-empty')).toBe('');
});
t('/en/builds/compare with the database down shows builds-error', async () => {
  expect(await audit(downApp.baseUrl, '/en/builds/compare?ids=abcdefgh,ijklmnop', 'builds-error')).toBe('');
});
