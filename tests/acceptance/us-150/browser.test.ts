// #150 (browser): under reduced motion no page of the 12 keeps a running transition or animation, the item's history
// skeleton is still, and with no preference the hover glow of the search button keeps its transition.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { pagesFor, runSeed, startSeededApp, startTestDb, type SeedResult, type TestDb } from '../support/e2e-seed.ts';
import { startMotionBrowser, type MotionBrowser } from '../support/motion-browser.ts';

let db: TestDb;
let app: { baseUrl: string; stop: () => Promise<void> };
let browser: MotionBrowser;
let seed: SeedResult;

beforeAll(async () => {
  db = await startTestDb();
  const run = await runSeed(db.url);
  if (run.code !== 0 || !run.result) throw new Error(`seedE2e failed: ${run.error || run.output}`);
  seed = run.result;
  app = await startSeededApp(db.url);
  browser = await startMotionBrowser(app.baseUrl);
}, 240_000);

afterAll(async () => {
  await browser?.close();
  await app?.stop();
  await db?.stop();
}, 60_000);

const EN = (path: string) => (path === '/' ? '/en' : `/en${path}`);

test('with reduced motion, longMotions is [] on each of the 12 PAGES after load, after focusing header-nav-market, and on /en/market while hovering market-search-submit', async () => {
  const pages = await pagesFor(seed);
  expect(pages).toHaveLength(12);
  const running: Record<string, unknown> = {};
  for (const page of pages) {
    const v = await browser.visitor('reduce');
    try {
      await v.open(EN(page.path));
      await v.waitForTestId(page.testid);
      const afterLoad = await v.motionsNow();
      await v.focusHeaderMarket();
      const afterFocus = await v.motionsNow();
      if (afterLoad.length) running[`${page.name} after load`] = afterLoad;
      if (afterFocus.length) running[`${page.name} after focus`] = afterFocus;
    } finally {
      await v.close();
    }
  }
  const v = await browser.visitor('reduce');
  try {
    await v.open('/en/market');
    await v.waitForTestId('market-search-submit');
    await v.hover('market-search-submit');
    const hovered = await v.motionsNow();
    if (hovered.length) running['market while hovering market-search-submit'] = hovered;
  } finally {
    await v.close();
  }
  expect(running).toEqual({});
}, 240_000);

test('with reduced motion, /en/market/T4_BAG shows its history skeleton with no running animation while the history request is held back', async () => {
  const v = await browser.visitor('reduce');
  try {
    await v.holdHistoryRequest();
    await v.open('/en/market/T4_BAG');
    await v.waitForHistorySkeleton();
    expect(await v.motionsNow()).toEqual([]);
  } finally {
    await v.close();
  }
}, 120_000);

test('with no reduced-motion preference, hovering market-search-submit on /en/market keeps at least one transition (the hover glow)', async () => {
  const v = await browser.visitor('no-preference');
  try {
    await v.open('/en/market');
    await v.waitForTestId('market-search-submit');
    await v.hover('market-search-submit');
    const motions = await v.motionsNow();
    expect(motions.filter((m) => m.kind === 'transition').length).toBeGreaterThanOrEqual(1);
  } finally {
    await v.close();
  }
}, 120_000);
