// #154 (browser): compose two builds, save them, list them, compare them, switch to French.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { runSeed, startSeededApp, startTestDb, type TestDb } from '../support/e2e-seed.ts';
import { startJourneyBrowser, type Journey } from '../support/journey-compare.ts';

let db: TestDb;
let app: { baseUrl: string; stop: () => Promise<void> };
let browser: Awaited<ReturnType<typeof startJourneyBrowser>>;
let v: Journey;
let slugA = '';
let slugB = '';

beforeAll(async () => {
  db = await startTestDb();
  const seed = await runSeed(db.url);
  if (seed.code !== 0) throw new Error(`seedE2e failed: ${seed.error || seed.output}`);
  app = await startSeededApp(db.url);
  browser = await startJourneyBrowser(app.baseUrl);
  v = await browser.visitor();
}, 180_000);

afterAll(async () => {
  await v?.close();
  await browser?.close();
  await app?.stop();
  await db?.stop();
}, 60_000);

const slugOf = (path: string) => /^\/en\/builds\/([^/?#]+)\?saved=1$/.exec(path)?.[1] ?? '';

const pickSword = async () => {
  await v.clickSlot('mainhand');
  await v.searchSlot('sword');
  await v.clickResult('T5_MAIN_SWORD');
  await v.waitForQualitySelect();
};

test('opening /en/builds, New build, picking a T5_MAIN_SWORD and saving "Journey A" lands on /en/builds/<slugA>?saved=1 with its share link', async () => {
  await v.open('/en/builds');
  await v.clickNewBuild();
  await v.waitForPathMatching(/^\/en\/builds\/new/);
  await pickSword();
  await v.nameBuild('Journey A');
  await v.clickSave();
  await v.waitForPathMatching(/^\/en\/builds\/[^/?#]+\?saved=1$/);
  slugA = slugOf(v.path());
  expect(slugA).not.toBe('');
  await v.waitForRemembered(slugA);
  expect(slugA).not.toBe('new');
  expect(await v.shareLink()).toMatch(new RegExp(`/en/builds/${slugA}$`));
});

test('a second build at quality 3 named "Journey B" saves under another slug on /en/builds/<slugB>?saved=1', async () => {
  await v.open('/en/builds/new');
  await pickSword();
  await v.setQuality(3);
  await v.waitForPathMatching(/T5_MAIN_SWORD(:|%3A)3/);
  await v.nameBuild('Journey B');
  await v.clickSave();
  await v.waitForPathMatching(/^\/en\/builds\/[^/?#]+\?saved=1$/);
  slugB = slugOf(v.path());
  expect(slugB).not.toBe('');
  await v.waitForRemembered(slugB);
  expect(slugB).not.toBe(slugA);
});

test('/en/builds lists Journey A and Journey B', async () => {
  await v.open('/en/builds');
  await v.waitForSavedItems();
  const texts = await v.savedListTexts();
  expect(texts.some((t) => t.includes('Journey A'))).toBe(true);
  expect(texts.some((t) => t.includes('Journey B'))).toBe(true);
});

// A cell reads "840 Best value +40 · +5.0%": the value is the leading number, in any locale's grouping.
const number = (s: string) => Number(/^[\d.,\s\u00a0\u202f]+/.exec(s)![0].replace(/\D/g, ''));

test('the comparison has A as reference, B ahead on item power with a "+" difference in "%" and the best mark', async () => {
  await v.open(`/en/builds/compare?ids=${slugA},${slugB}`);
  await v.waitForColumns();
  const columns = await v.columns();
  expect(columns).toHaveLength(2);
  expect(columns[0].href).toBe(`/en/builds/${slugA}`);
  expect(columns[1].href).toBe(`/en/builds/${slugB}`);
  expect(columns[0].text).toContain('Reference');
  expect(columns[1].text).not.toContain('Reference');

  const [a, b] = await v.row('Item power');
  expect(number(b.text)).toBeGreaterThan(number(a.text));
  expect(b.diff).not.toBeNull();
  expect(b.diff!.startsWith('+')).toBe(true);
  expect(b.diff!.endsWith('%')).toBe(true);
  expect(b.best).toBe(true);
});

test('switching to FR lands on /fr/builds/compare?ids=<slugA>,<slugB> with the same columns and French formatting', async () => {
  const [enA, enB] = await v.row('Item power');
  await v.clickLangSwitch();
  const frPath = `/fr/builds/compare?ids=${slugA},${slugB}`;
  await v.waitForPath(frPath);
  await v.waitForColumns();
  expect(v.path()).toBe(frPath);
  expect(await v.columns()).toHaveLength(2);

  const [a, b] = await v.row("Puissance d'objet");
  const frNumber = (n: number) => new Intl.NumberFormat('fr').format(n).replace(/[\s  ]+/g, ' ');
  expect(a.text.startsWith(frNumber(number(enA.text)))).toBe(true);
  expect(b.text.startsWith(frNumber(number(enB.text)))).toBe(true);
  expect(b.diff!.startsWith('+')).toBe(true);
  expect(b.diff!.endsWith('%')).toBe(true);
  const abs = new Intl.NumberFormat('fr', { signDisplay: 'exceptZero' })
    .format(number(enB.text) - number(enA.text))
    .replace(/[\s  ]+/g, ' ');
  expect(b.diff!.startsWith(abs)).toBe(true);
  // The relative difference is the English one in French: decimal comma.
  const enPct = enB.diff!.split('·')[1].trim().replace('%', '');
  expect(b.diff!.split('·')[1]).toContain(enPct.replace('.', ','));
  expect(b.best).toBe(true);
});

// Item icons are <img> from the game's render CDN: the layer aborts them, so they are the one tolerated exception.
test('the browser made no request outside 127.0.0.1 (other than aborted item icons)', () => {
  expect(v.foreignHosts()).toEqual([]);
});
