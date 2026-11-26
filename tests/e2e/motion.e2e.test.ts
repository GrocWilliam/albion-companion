// #150: under prefers-reduced-motion no transition or animation runs on any of the 12 PAGES, after load, after focusing
// the first header link and while hovering a Button; without the preference the hover glow still transitions.
// Built app on a seedE2e database; every request outside 127.0.0.1 is aborted.
import { afterAll, beforeAll, expect, test as bunTest } from 'bun:test';
import { existsSync } from 'node:fs';
import { startTestDb, type TestDb } from '../../scripts/test-db';
import { startApp, type App } from '../support/app';
import { launchBrowser, type Browser } from '../support/browser';
import { longMotions } from '../support/motion';
import { PAGES } from '../support/pages';
import { COLLECTOR_BIN, seedE2e, type SeedResult } from '../support/seed';

// seedE2e runs one build/collector pass: without collector/go.mod (a clean copy in us-3) there is no binary.
const hasCollector = existsSync(COLLECTOR_BIN);
const test = hasCollector ? bunTest : bunTest.skip;

/* eslint-disable @typescript-eslint/no-explicit-any */
let db: TestDb;
let app: App;
let browser: Browser;
let seed: SeedResult;

beforeAll(async () => {
  if (!hasCollector) return;
  db = await startTestDb();
  seed = await seedE2e(db.url);
  app = await startApp({ databaseUrl: db.url });
  browser = await launchBrowser();
}, 240_000);

afterAll(async () => {
  await browser?.close();
  await app?.stop();
  await db?.stop();
}, 60_000);

const openPage = async (context: any, path: string) => {
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  await page.route('**/*', (route: any) => {
    const u = new URL(route.request().url());
    if (!/^(https?|wss?):$/.test(u.protocol) || u.hostname === '127.0.0.1') return route.continue();
    return route.abort();
  });
  await page.goto(`${app.baseUrl}${path}`);
  await page.waitForSelector('body[data-hydrated="true"]', { state: 'attached' });
  return page;
};

test('reduced motion: no running transition or animation on the 12 pages, after focus and on a Button hover', async () => {
  const context: any = await browser.newContext({ locale: 'en-US', reducedMotion: 'reduce' });
  try {
    const pages = PAGES(seed);
    expect(pages).toHaveLength(12);
    for (const p of pages) {
      const page = await openPage(context, `/en${p.path === '/' ? '' : p.path}`);
      await page.getByTestId(p.testid).first().waitFor({ state: 'attached' });
      expect(await longMotions(page), `${p.name}: after load`).toEqual([]);

      await page.getByTestId('header-nav-market').focus();
      expect(await longMotions(page), `${p.name}: after focusing the first header link`).toEqual([]);

      // A Button where the page has one; home has none, so its header language switch (the same hover glow) is hovered.
      const button = page.locator('main button').first();
      await ((await button.count()) > 0 ? button : page.getByTestId('header-lang-switch')).hover();
      expect(await longMotions(page), `${p.name}: while hovering a Button`).toEqual([]);
      await page.close();
    }
  } finally {
    await context.close();
  }
}, 600_000);

test('no preference: hovering the market search button keeps its hover glow transition', async () => {
  const context: any = await browser.newContext({ locale: 'en-US', reducedMotion: 'no-preference' });
  try {
    const page = await openPage(context, '/en/market');
    await page.getByTestId('market-search-submit').hover();
    const motions = await longMotions(page);
    expect(motions.filter((m) => m.kind === 'transition').length).toBeGreaterThan(0);
    await page.close();
  } finally {
    await context.close();
  }
}, 120_000);
