// #127 (browser): the language switch keeps the ids and the reference; the best cell has an icon and a border.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { frenchOf } from '../support/build-editor.ts';
import { saveNamed, startCompareBrowser } from '../support/build-compare.ts';

let browser: Awaited<ReturnType<typeof startCompareBrowser>>;
let a = '';
let b = '';
let c = '';
let d = '';
const base = () => {
  const u = process.env.COMPARE_URL;
  if (!u) throw new Error('COMPARE_URL is not set: the app did not start (see run.sh output)');
  return u;
};
beforeAll(async () => {
  const slot = (itemId: string) => ({ mainhand: { itemId, quality: 1 } });
  a = await saveNamed(base(), 'Build A', slot('T4_MAIN_SWORD'));
  b = await saveNamed(base(), 'Build B', slot('T5_MAIN_SWORD'));
  c = await saveNamed(base(), 'Build C', { ...slot('T4_MAIN_SWORD'), head: { itemId: 'T4_HEAD_LEATHER_SET1', quality: 1 } });
  d = await saveNamed(base(), 'Build D', slot('T6_2H_CLAYMORE'));
  browser = await startCompareBrowser(base());
}, 60_000);
afterAll(async () => {
  await browser?.close();
}, 60_000);

test('clicking the language switch on ?ids=a,b,c,d&ref=b lands on /fr/ with the same query, b still the reference', async () => {
  const v = await browser.visitor();
  try {
    const query = `ids=${a},${b},${c},${d}&ref=${b}`;
    await v.open(`/en/builds/compare?${query}`);
    await v.clickLangSwitch();
    await v.waitForPath(`/fr/builds/compare?${query}`);
    expect(v.path()).toBe(`/fr/builds/compare?${query}`);
    await v.waitForRows();
    const texts = await v.referenceColumnTexts();
    expect(texts.length).toBe(4);
    const marker = frenchOf('Reference');
    expect(marker, 'a builds_* message "Reference" with a French text').not.toBeNull();
    expect(texts.map((t) => t.includes(marker!))).toEqual([false, true, false, false]);
  } finally {
    await v.close();
  }
});

test('on ?ids=a,b the best cell of each row is visibly marked with an icon and a border', async () => {
  const v = await browser.visitor();
  try {
    await v.open(`/en/builds/compare?ids=${a},${b}`);
    await v.waitForRows();
    const marks = await v.bestMarks();
    expect(marks.length).toBeGreaterThan(0);
    for (const row of marks) {
      expect(row.length).toBeGreaterThan(0);
      for (const m of row) {
        expect(m.visible).toBe(true);
        expect(m.hasIcon).toBe(true);
        expect(m.bordered).toBe(true);
      }
    }
  } finally {
    await v.close();
  }
});
