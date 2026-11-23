// #125 (browser): changing a slot's quality select updates the URL and the live sheet. Runs against EDITOR_URL.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { fmt, numbersIn, startEditorBrowser } from '../support/build-editor.ts';

let browser: Awaited<ReturnType<typeof startEditorBrowser>>;
beforeAll(async () => {
  const base = process.env.EDITOR_URL;
  if (!base) throw new Error('EDITOR_URL is not set: the app did not start (see run.sh output)');
  browser = await startEditorBrowser(base);
});
afterAll(async () => {
  await browser?.close();
}, 60_000);

test('changing the main hand quality to 5 gives mainhand=T4_MAIN_SWORD:5 and item power 800', async () => {
  const v = await browser.visitor();
  try {
    await v.open('/en/builds/new?mainhand=T4_MAIN_SWORD:1');
    await v.chooseQuality('5');
    await v.waitForParam('mainhand', 'T4_MAIN_SWORD:5');
    expect(v.param('mainhand')).toBe('T4_MAIN_SWORD:5');
    await v.waitForItemPower(fmt('en', 800));
    expect(numbersIn(await v.itemPower())).toContain(fmt('en', 800));
  } finally {
    await v.close();
  }
});
