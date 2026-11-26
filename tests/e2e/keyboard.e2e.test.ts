// Keyboard walks (Tab order, ember focus ring) of the 12 pages of docs/ui.md at 1280x800 EN on a seedE2e app.
// Only 127.0.0.1 is contacted.
import { existsSync } from 'node:fs';
import { afterAll, beforeAll, expect, test as bunTest } from 'bun:test';
import { startTestDb, type TestDb } from '../../scripts/test-db';
import { startApp, type App } from '../support/app';
import { launchBrowser, type Browser } from '../support/browser';
import { inVisualOrder, tabWalk } from '../support/keyboard';
import { PAGES } from '../support/pages';
import { COLLECTOR_BIN, seedE2e, type SeedResult } from '../support/seed';

const HAS_COLLECTOR = existsSync(COLLECTOR_BIN);
const test = HAS_COLLECTOR ? bunTest : bunTest.skip;
let db: TestDb;
let app: App;
let browser: Browser;
let seed: SeedResult;

beforeAll(async () => {
  if (!HAS_COLLECTOR) return;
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

type Item = { tag: string; testid: string; text: string; href: string | null };
const label = (e: Item) => `${e.tag}[${e.testid}|${e.text.slice(0, 40)}|${e.href ?? ''}]`;

async function walkPage(path: string, waitFor: string[]): Promise<string[]> {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    await page.goto(`${app.baseUrl}/en${path === '/' ? '' : path}`);
    await page.evaluate(
      `new Promise(r => { const t = () => document.body.dataset.hydrated === 'true' ? r(true) : setTimeout(t, 50); t(); })`,
    );
    for (const id of waitFor) await page.getByTestId(id).waitFor();
    const entries = await tabWalk(page as unknown as Parameters<typeof tabWalk>[0], 150);
    const dom = await page.evaluate<Item[]>(`(() => {
      const out = [];
      for (const el of document.querySelectorAll('a[href], button, input, select')) {
        if (el.disabled || (el.tagName === 'INPUT' && el.type === 'hidden')) continue;
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        if (s.visibility === 'hidden' || s.display === 'none' || r.width === 0 || r.height === 0) continue;
        if (el.closest('[inert],[hidden]')) continue;
        out.push({ tag: el.tagName.toLowerCase(), testid: el.getAttribute('data-testid') ?? '',
          text: (el.textContent ?? '').trim(), href: el.getAttribute('href') });
      }
      return out;
    })()`);
    const tally = (l: Item[]) => {
      const m = new Map<string, number>();
      for (const e of l) m.set(label(e), (m.get(label(e)) ?? 0) + 1);
      return m;
    };
    const want = tally(dom);
    const got = tally(entries);
    const problems: string[] = [];
    for (const [k, n] of want) if ((got.get(k) ?? 0) < n) problems.push(`not reached: ${k}`);
    for (const [k, n] of got)
      if (n > (want.get(k) ?? 0) && /^(a|button|input|select)\[/.test(k)) problems.push(`extra: ${k}`);
    const bad = inVisualOrder(entries);
    if (bad)
      problems.push(
        `out of visual order: ${label(bad[0] as unknown as Item)} then ${label(bad[1] as unknown as Item)}`,
      );
    for (const e of entries) if (!e.ring) problems.push(`no ember focus ring: ${label(e)}`);
    if (entries.length === 0) problems.push('nothing reached');
    const positive = await page.evaluate<number>(
      `[...document.querySelectorAll('[tabindex]')].filter((e) => Number(e.getAttribute('tabindex')) > 0).length`,
    );
    if (positive) problems.push('positive tabindex');
    return problems;
  } finally {
    await context.close();
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
async function walkArmory(path: string, waitFor: string, saved?: string): Promise<string[]> {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  try {
    const page = (await context.newPage()) as any;
    page.setDefaultTimeout(20_000);
    if (saved) await page.addInitScript((v: string) => localStorage.setItem('ac.savedBuilds', v), saved);
    await page.goto(app.baseUrl + path);
    await page.getByTestId(waitFor).first().waitFor();
    await page.waitForSelector('body[data-hydrated="true"]', { state: 'attached' });
    const expected: number = await page.evaluate(
      () =>
        Array.from(
          document.querySelectorAll<HTMLElement>('a[href], button, input:not([type="hidden"]), select'),
        ).filter((e) => !(e as HTMLButtonElement).disabled && e.tabIndex >= 0 && e.checkVisibility()).length,
    );
    const entries = await tabWalk(page, expected + 20);
    expect(entries.length).toBe(expected);
    expect(inVisualOrder(entries)).toBeNull();
    expect(entries.filter((e) => !e.ring).map((e) => `${e.tag}[${e.testid}]`)).toEqual([]);
    return entries.map((e) => e.testid);
  } finally {
    await context.close();
  }
}

const WALKED = ['home', 'about', 'market', 'gold', 'routes', 'item', 'craft', 'ranking'];

for (const name of WALKED) {
  test(`${name}: Tab reaches every control once, in visual order, with the ember ring`, async () => {
    const p = PAGES(seed).find((x) => x.name === name)!;
    const problems = await walkPage(p.path, [p.testid]);
    expect(problems, problems.join('\n')).toEqual([]);
  }, 120_000);
}

test('/en/builds is walked by Tab', async () => {
  if (!HAS_COLLECTOR) return;
  const saved = JSON.stringify(seed.buildSlugs.map((slug, i) => ({ slug, name: `Build ${i + 1}` })));
  expect(await walkArmory('/en/builds', 'builds-saved-item', saved)).toContain('builds-saved-item');
}, 60_000);

test('/en/builds/new is walked by Tab', async () => {
  if (!HAS_COLLECTOR) return;
  const ids = await walkArmory('/en/builds/new?mainhand=T5_MAIN_SWORD:1&bag=T4_BAG:1', 'build-slot-mainhand');
  expect(ids).toContain('build-slot-bag');
  expect(ids).toContain('build-quality-select');
}, 60_000);

test('/en/builds/[slug] is walked by Tab', async () => {
  if (!HAS_COLLECTOR) return;
  const ids = await walkArmory(`/en/builds/${seed.buildSlugs[0]}`, 'build-city-select');
  expect(ids).toContain('build-edit-link');
  expect(ids).toContain('build-city-select');
}, 60_000);

test('/en/builds/compare is walked by Tab', async () => {
  if (!HAS_COLLECTOR) return;
  await walkArmory(`/en/builds/compare?ids=${seed.buildSlugs.join(',')}`, 'compare-column');
}, 60_000);
