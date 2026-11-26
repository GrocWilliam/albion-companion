// Journey 1 (Armory): compose two builds, save them, list them, compare them, switch to FR. Browser at 1280x800, EN,
// empty localStorage, on the built app with a seedE2e database. Every request leaving 127.0.0.1 is recorded and aborted.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { startTestDb, type TestDb } from '../../scripts/test-db';
import { startApp, type App } from '../support/app';
import { COLLECTOR_BIN, seedE2e } from '../support/seed';

// seedE2e runs one build/collector pass: without collector/go.mod (a clean copy in us-3) there is no binary.
const HAS_COLLECTOR = existsSync(COLLECTOR_BIN);
/* eslint-disable @typescript-eslint/no-explicit-any */
let db: TestDb;
let app: App;
let browser: any;
let context: any;
let page: any;
const foreign = new Set<string>();
let slugA = '';
let slugB = '';

beforeAll(async () => {
  if (!HAS_COLLECTOR) return;
  db = await startTestDb();
  await seedE2e(db.url);
  app = await startApp({ databaseUrl: db.url });
  const { chromium } = createRequire(`${process.env.PLAYWRIGHT_DIR}/node_modules/`)('playwright-core');
  browser = process.env.PW_WS_ENDPOINT
    ? await chromium.connect(process.env.PW_WS_ENDPOINT)
    : await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  page = await context.newPage();
  page.setDefaultTimeout(20_000);
  await page.route('**/*', (route: any) => {
    const req = route.request();
    const u = new URL(req.url());
    if (!/^(https?|wss?):$/.test(u.protocol) || u.hostname === '127.0.0.1') return route.continue();
    if (req.resourceType() !== 'image') foreign.add(u.hostname); // item icons come from a CDN: aborted, tolerated
    return route.abort();
  });
}, 180_000);

afterAll(async () => {
  await context?.close();
  await browser?.close();
  await app?.stop();
  await db?.stop();
}, 60_000);

const tid = (id: string) => page.getByTestId(id);
const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
const path = () => new URL(page.url()).pathname + new URL(page.url()).search;
const open = async (p: string) => {
  await page.goto(`${app.baseUrl}${p}`);
  await page.waitForSelector('body[data-hydrated="true"]', { state: 'attached' });
};
const saved = /^\/en\/builds\/([^/?#]+)\?saved=1$/;

const pickSword = async () => {
  await tid('build-slot-mainhand').click();
  const search = tid('build-slot-search');
  await search.locator('input[name="pq"]').fill('sword');
  await search.locator('button[type="submit"]').click();
  await page.waitForURL((u: URL) => u.searchParams.get('pq') === 'sword');
  await page.waitForSelector('body[data-hydrated="true"]', { state: 'attached' });
  const hrefs = (await tid('build-search-result').evaluateAll((els: Element[]) =>
    els.map((e) => e.getAttribute('href') ?? ''),
  )) as string[];
  const idx = hrefs.findIndex((h) =>
    [...new URL(h, 'http://127.0.0.1').searchParams.values()].some((v) => v.split(':')[0] === 'T5_MAIN_SWORD'),
  );
  expect(idx).toBeGreaterThanOrEqual(0);
  await tid('build-search-result').nth(idx).click();
  await tid('build-quality-select').first().waitFor();
};

const save = async (name: string) => {
  await tid('build-name-input').fill(name);
  await tid('build-save').locator('button[type="submit"]').click();
  await page.waitForURL((u: URL) => saved.test(u.pathname + u.search));
  const slug = saved.exec(path())![1];
  await tid('build-share-link').waitFor();
  await page.waitForFunction((s: string) => (localStorage.getItem('ac.savedBuilds') ?? '').includes(s), slug);
  return slug;
};

const row = async (label: string) => {
  const rows = (await tid('compare-row').evaluateAll((els: Element[]) =>
    els.map((r) => ({
      label: r.querySelector('th')?.textContent ?? '',
      cells: Array.from(r.querySelectorAll('td')).map((td) => ({
        text: td.textContent ?? '',
        diff: td.querySelector('[data-testid="compare-diff"]')?.textContent ?? null,
        best: td.querySelector('[data-testid="compare-best"]') !== null,
      })),
    })),
  )) as { label: string; cells: { text: string; diff: string | null; best: boolean }[] }[];
  const found = rows.find((r) => norm(r.label).startsWith(label));
  if (!found) throw new Error(`no row ${label}`);
  return found.cells.map((c) => ({ text: norm(c.text), diff: c.diff === null ? null : norm(c.diff), best: c.best }));
};
const number = (s: string) => Number(/^[\d.,\s]+/.exec(s)![0].replace(/\D/g, ''));

test.skipIf(!HAS_COLLECTOR)(
  'save Journey A from /en/builds: URL and share link',
  async () => {
    await open('/en/builds');
    await tid('builds-new').click();
    await page.waitForURL((u: URL) => u.pathname === '/en/builds/new');
    await pickSword();
    slugA = await save('Journey A');
    expect(slugA).not.toBe('new');
    expect(norm(await tid('build-share-link').innerText())).toMatch(new RegExp(`/en/builds/${slugA}$`));
  },
  60_000,
);

test.skipIf(!HAS_COLLECTOR)(
  'save Journey B at quality 3 under another slug',
  async () => {
    await open('/en/builds/new');
    await pickSword();
    await tid('build-quality-select').first().selectOption('3');
    await page.waitForURL((u: URL) => /T5_MAIN_SWORD(:|%3A)3/.test(u.pathname + u.search));
    slugB = await save('Journey B');
    expect(slugB).not.toBe(slugA);
  },
  60_000,
);

test.skipIf(!HAS_COLLECTOR)(
  '/en/builds lists both builds',
  async () => {
    await open('/en/builds');
    await tid('builds-saved-item').first().waitFor();
    const texts = (
      (await tid('builds-saved-item').evaluateAll((els: Element[]) => els.map((e) => e.textContent ?? ''))) as string[]
    ).map(norm);
    expect(texts.some((t) => t.includes('Journey A'))).toBe(true);
    expect(texts.some((t) => t.includes('Journey B'))).toBe(true);
  },
  60_000,
);

test.skipIf(!HAS_COLLECTOR)(
  'the comparison shows B ahead of reference A, then the same in FR',
  async () => {
    await open(`/en/builds/compare?ids=${slugA},${slugB}`);
    await tid('compare-column').first().waitFor();
    const columns = (await tid('compare-column').evaluateAll((els: Element[]) =>
      els.map((e) => ({ text: e.textContent ?? '', href: e.querySelector('a')?.getAttribute('href') ?? null })),
    )) as { text: string; href: string | null }[];
    expect(columns).toHaveLength(2);
    expect(columns[0].href).toBe(`/en/builds/${slugA}`);
    expect(columns[0].text).toContain('Reference');
    expect(columns[1].text).not.toContain('Reference');
    const [a, b] = await row('Item power');
    expect(number(b.text)).toBeGreaterThan(number(a.text));
    expect(b.diff!.startsWith('+')).toBe(true);
    expect(b.diff!.endsWith('%')).toBe(true);
    expect(b.best).toBe(true);

    await tid('header-lang-switch').click();
    const fr = `/fr/builds/compare?ids=${slugA},${slugB}`;
    await page.waitForURL((u: URL) => u.pathname + u.search === fr);
    await tid('compare-column').first().waitFor();
    expect(await tid('compare-column').count()).toBe(2);
    const [, fb] = await row("Puissance d'objet");
    expect(fb.diff!.startsWith('+')).toBe(true);
    expect(fb.diff!.endsWith('%')).toBe(true);
    expect(fb.best).toBe(true);
    expect(number(fb.text)).toBe(number(b.text));
  },
  60_000,
);

test.skipIf(!HAS_COLLECTOR)('no request left 127.0.0.1', () => {
  expect([...foreign]).toEqual([]);
});
