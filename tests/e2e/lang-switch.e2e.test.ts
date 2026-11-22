import { afterAll, beforeAll, expect, test } from 'bun:test';
import { startTestDb, type TestDb } from '../../scripts/test-db';
import { startApp, type App } from '../support/app';
import { launchBrowser, type Browser } from '../support/browser';

let db: TestDb;
let app: App;
let browser: Browser;

beforeAll(async () => {
  db = await startTestDb();
  app = await startApp({ databaseUrl: db.url });
  browser = await launchBrowser();
}, 60_000);

afterAll(async () => {
  await browser?.close();
  await app?.stop();
  await db?.stop();
}, 60_000);

test('clicking the language switch on /en/builds goes to /fr/builds and stores lang=fr', async () => {
  const context = await browser.newContext({ locale: 'en-US', reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    // Generous: on a loaded CI box (acceptance shards each running make test) the click waited > 5 s for a stable link.
    page.setDefaultTimeout(20_000);
    await page.goto(`${app.baseUrl}/en/builds`);
    await page.getByTestId('header-lang-switch').click();
    await page.waitForURL((url) => url.pathname === '/fr/builds');
    expect((await page.getByTestId('header-nav-armory').innerText()).trim()).toBe('Armurerie');
    expect((await context.cookies()).find((c) => c.name === 'lang')?.value).toBe('fr');
  } finally {
    await context.close();
  }
}, 60_000);
