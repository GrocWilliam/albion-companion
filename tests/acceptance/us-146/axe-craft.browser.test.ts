// #146 (browser): zero axe violations (WCAG 2.1 A/AA, no rule disabled, nothing filtered) on the crafting pages.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { runSeed, startSeededApp, startTestDb, type TestDb } from '../support/e2e-seed.ts';
import { closedDatabaseUrl, startAuditBrowser } from '../support/a11y-craft.ts';

type Seed = { craftItemId: string; intermediateId: string; category: string };
let db: TestDb;
let app: { baseUrl: string; stop: () => Promise<void> };
let downApp: { baseUrl: string; stop: () => Promise<void> };
let browser: Awaited<ReturnType<typeof startAuditBrowser>>;
let seed: Seed;

beforeAll(async () => {
  db = await startTestDb();
  const run = await runSeed(db.url);
  if (!run.result) throw new Error(`seedE2e failed: ${run.error || run.output}`);
  seed = run.result;
  app = await startSeededApp(db.url);
  downApp = await startSeededApp(await closedDatabaseUrl());
  browser = await startAuditBrowser();
}, 240_000);

afterAll(async () => {
  await browser?.close();
  await downApp?.stop();
  await app?.stop();
  await db?.stop();
}, 60_000);

const summary = () =>
  `/craft?item=${seed.craftItemId}&craftCity=Martlock&craft=${seed.intermediateId}`;

for (const lang of ['en', 'fr']) {
  test(`axe finds no violation on /${lang}/craft (form only)`, async () => {
    expect(await browser.audit(app.baseUrl, `/${lang}/craft`, 'craft-item-input')).toBe('');
  });

  test(`axe finds no violation on /${lang}/craft with summary, tree, shopping list and constants version`, async () => {
    expect(seed.craftItemId).toBe('T4_BAG');
    expect(seed.intermediateId).toBe('T4_LEATHER');
    const path = `/${lang}${summary()}`;
    expect(await browser.audit(app.baseUrl, path, 'craft-result')).toBe('');
    expect(await browser.audit(app.baseUrl, path, 'craft-tree')).toBe('');
    expect(await browser.audit(app.baseUrl, path, 'craft-shopping-list')).toBe('');
    expect(await browser.audit(app.baseUrl, path, 'craft-constants-version')).toBe('');
  });
}

test('axe finds no violation on /en/craft?item=bag (candidate list craft-item-option)', async () => {
  expect(await browser.audit(app.baseUrl, '/en/craft?item=bag', 'craft-item-option')).toBe('');
});

test('axe finds no violation on /en/craft?item=zzzz (craft-empty)', async () => {
  expect(await browser.audit(app.baseUrl, '/en/craft?item=zzzz', 'craft-empty')).toBe('');
});

test('axe finds no violation on /en/craft/ranking (form only)', async () => {
  expect(await browser.audit(app.baseUrl, '/en/craft/ranking', 'ranking-category-select')).toBe('');
});

for (const lang of ['en', 'fr']) {
  test(`axe finds no violation on /${lang}/craft/ranking with a category and Martlock`, async () => {
    const path = `/${lang}/craft/ranking?category=${seed.category}&craftCity=Martlock`;
    expect(await browser.audit(app.baseUrl, path, 'ranking-table')).toBe('');
  });
}

test('axe finds no violation on /en/craft?item=T4_BAG with the database down (craft-error, status 200)', async () => {
  expect(await browser.audit(downApp.baseUrl, '/en/craft?item=T4_BAG', 'craft-error')).toBe('');
});
