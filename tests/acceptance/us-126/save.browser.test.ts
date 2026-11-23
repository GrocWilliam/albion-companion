// #126 (browser): type a name, click "Save and share", land on the saved build, find it in /en/builds.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { startSaveBrowser } from '../support/build-save.ts';

let browser: Awaited<ReturnType<typeof startSaveBrowser>>;
beforeAll(async () => {
  const base = process.env.SAVE_URL;
  if (!base) throw new Error('SAVE_URL is not set: the app did not start (see run.sh output)');
  browser = await startSaveBrowser(base);
});
afterAll(async () => {
  await browser?.close();
}, 60_000);

test('typing "Duelist" and clicking Save and share lands on /en/builds/<slug>?saved=1; /en/builds then lists it', async () => {
  const v = await browser.visitor();
  try {
    await v.open('/en/builds/new?mainhand=T4_MAIN_SWORD:1');
    await v.saveAs('Duelist');
    await v.waitForPathStart('/en/builds/');
    const u = v.url();
    const m = /^\/en\/builds\/([^/]+)$/.exec(u.pathname);
    expect(m, u.pathname).not.toBeNull();
    expect(m![1]).not.toBe('new');
    expect(u.searchParams.get('saved')).toBe('1');
    const slug = m![1];
    expect(await v.shareLink()).toBe(`${u.origin}/en/builds/${slug}`);

    await v.open('/en/builds');
    await v.waitForItems('builds-saved-item');
    const items = await v.allOf('builds-saved-item');
    const hit = items.find((i) => i.text.includes('Duelist'));
    expect(hit).toBeDefined();
    expect(hit!.href).toBe(`/en/builds/${slug}`);
  } finally {
    await v.close();
  }
});
