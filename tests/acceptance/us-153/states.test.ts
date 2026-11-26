// #153: empty and error states of /market, /craft and /builds/compare, over HTTP (seedE2e app and an app whose
// DATABASE_URL points at a closed port), then axe in a browser on the six states.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { runSeed, startSeededApp, startTestDb, type TestDb } from '../support/e2e-seed.ts';
import { closedDatabaseUrl, startAuditBrowser } from '../support/a11y-craft.ts';
import { hasTestId, linksIn, openPath, roleOf, textOf } from '../support/states.ts';

type App = { baseUrl: string; stop: () => Promise<void> };
let db: TestDb;
let app: App;
let downApp: App;
let alpha = '';
let browser: Awaited<ReturnType<typeof startAuditBrowser>>;

beforeAll(async () => {
  db = await startTestDb();
  const run = await runSeed(db.url);
  if (!run.result) throw new Error(`seedE2e failed: ${run.error || run.output}`);
  alpha = run.result.buildSlugs[0];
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

const MARKET_ERROR = { en: 'The market data could not be loaded.', fr: "Les données du marché n'ont pas pu être chargées." };

describe('/market with the database down', () => {
  test('/en/market?q=bag answers 200 with market-error, the search input and no market-empty', async () => {
    const p = await openPath(downApp.baseUrl, '/en/market?q=bag');
    expect(p.status).toBe(200);
    expect(textOf(p, 'market-error')).toBe(MARKET_ERROR.en);
    expect(roleOf(p, 'market-error')).toBe('alert');
    expect(hasTestId(p, 'market-search-input')).toBe(true);
    expect(hasTestId(p, 'market-empty')).toBe(false);
  });
  test('/fr/market?q=bag shows the French message', async () => {
    const p = await openPath(downApp.baseUrl, '/fr/market?q=bag');
    expect(p.status).toBe(200);
    expect(textOf(p, 'market-error')).toBe(MARKET_ERROR.fr);
    expect(hasTestId(p, 'market-empty')).toBe(false);
  });
  test('/en/market answers 200', async () => {
    const p = await openPath(downApp.baseUrl, '/en/market');
    expect(p.status).toBe(200);
    expect(hasTestId(p, 'market-error')).toBe(true);
  });
});

describe('/market on the seeded database', () => {
  test('?q=zzzz shows market-empty and no market-error', async () => {
    const p = await openPath(app.baseUrl, '/en/market?q=zzzz');
    expect(p.status).toBe(200);
    expect(hasTestId(p, 'market-empty')).toBe(true);
    expect(hasTestId(p, 'market-error')).toBe(false);
  });
});

describe('/builds/compare', () => {
  test('without ids: 200, compare-empty with the English line and a link to /en/builds, no compare-error', async () => {
    const p = await openPath(app.baseUrl, '/en/builds/compare');
    expect(p.status).toBe(200);
    expect(textOf(p, 'compare-empty')).toContain('Pick 2 to 4 saved builds to compare.');
    expect(linksIn(p, 'compare-empty')).toContain('/en/builds');
    expect(hasTestId(p, 'compare-error')).toBe(false);
  });
  test('without ids in French: the French line and a link to /fr/builds', async () => {
    const p = await openPath(app.baseUrl, '/fr/builds/compare');
    expect(p.status).toBe(200);
    expect(textOf(p, 'compare-empty')).toContain('Choisissez de 2 à 4 builds enregistrés à comparer.');
    expect(linksIn(p, 'compare-empty')).toContain('/fr/builds');
    expect(hasTestId(p, 'compare-error')).toBe(false);
  });
  test('one id still shows compare-error "Compare 2 to 4 builds."', async () => {
    const p = await openPath(app.baseUrl, `/en/builds/compare?ids=${alpha}`);
    expect(p.status).toBe(200);
    expect(textOf(p, 'compare-error')).toBe('Compare 2 to 4 builds.');
    expect(hasTestId(p, 'compare-empty')).toBe(false);
  });
  test('five ids still show compare-error "Compare 2 to 4 builds."', async () => {
    const p = await openPath(app.baseUrl, '/en/builds/compare?ids=aaaaaaaa,bbbbbbbb,cccccccc,dddddddd,eeeeeeee');
    expect(p.status).toBe(200);
    expect(textOf(p, 'compare-error')).toBe('Compare 2 to 4 builds.');
    expect(hasTestId(p, 'compare-empty')).toBe(false);
  });
  test('a malformed id still shows compare-error "Compare 2 to 4 builds."', async () => {
    const p = await openPath(app.baseUrl, `/en/builds/compare?ids=${alpha},bad`);
    expect(textOf(p, 'compare-error')).toBe('Compare 2 to 4 builds.');
    expect(hasTestId(p, 'compare-empty')).toBe(false);
  });
  test('an unknown slug shows compare-error "Build not found."', async () => {
    const p = await openPath(app.baseUrl, `/en/builds/compare?ids=${alpha},Zz9Zz9Zz`);
    expect(p.status).toBe(200);
    expect(textOf(p, 'compare-error')).toBe('Build not found.');
    expect(hasTestId(p, 'compare-empty')).toBe(false);
  });
  test('with the database down, two ids answer 200 with builds-error', async () => {
    const p = await openPath(downApp.baseUrl, `/en/builds/compare?ids=${alpha},${alpha.split('').reverse().join('')}`);
    expect(p.status).toBe(200);
    expect(hasTestId(p, 'builds-error')).toBe(true);
  });
});

describe('/craft', () => {
  test('?item=zzzz shows craft-empty', async () => {
    const p = await openPath(app.baseUrl, '/en/craft?item=zzzz');
    expect(p.status).toBe(200);
    expect(hasTestId(p, 'craft-empty')).toBe(true);
    expect(hasTestId(p, 'craft-error')).toBe(false);
  });
  test('with the database down, ?item=T4_BAG answers 200 with craft-error and the form still shown', async () => {
    const p = await openPath(downApp.baseUrl, '/en/craft?item=T4_BAG');
    expect(p.status).toBe(200);
    expect(hasTestId(p, 'craft-error')).toBe(true);
    expect(hasTestId(p, 'craft-item-input')).toBe(true);
  });
});

// (browser) the six states are visible and axe finds no violation on each.
describe('axe on the screen states', () => {
  const states: [string, 'app' | 'down', string, () => string][] = [
    ['/en/market empty', 'app', '/en/market?q=zzzz', () => 'market-empty'],
    ['/en/market error', 'down', '/en/market?q=bag', () => 'market-error'],
    ['/en/craft empty', 'app', '/en/craft?item=zzzz', () => 'craft-empty'],
    ['/en/craft error', 'down', '/en/craft?item=T4_BAG', () => 'craft-error'],
    ['/en/builds/compare empty', 'app', '/en/builds/compare', () => 'compare-empty'],
    ['/en/builds/compare error', 'down', '/en/builds/compare?ids=aaaaaaaa,bbbbbbbb', () => 'builds-error'],
  ];
  for (const [name, which, path, id] of states) {
    test(`${name}: the state is visible and axe finds no violation`, async () => {
      const base = which === 'app' ? app.baseUrl : downApp.baseUrl;
      expect(await browser.audit(base, path, id())).toBe('');
    });
  }
});
