// #110 criteria 1 and 2 (browser): the data-hydrated marker on <body>, and the server selector choice made only once
// the page has hydrated (the cookie is then set).
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { rawHtml } from '../support/app.ts';
import { startBrowser } from '../support/browser.ts';

let browser: Awaited<ReturnType<typeof startBrowser>>;
beforeAll(async () => {
  browser = await startBrowser();
}, 60_000);
afterAll(async () => {
  await browser?.close();
}, 60_000);

describe('hydration marker (browser)', () => {
  test('given /en loaded in a browser, when hydration finishes, then <body> has data-hydrated="true"', async () => {
    const user = await browser.visitor();
    try {
      await user.open('/en');
      expect(await user.hydrated()).toBe('true');
    } finally {
      await user.close();
    }
  });

  test('given /en, the server-rendered HTML (before hydration) has a <body> without data-hydrated="true"', async () => {
    const html = await rawHtml('/en');
    const body = html.match(/<body\b[^>]*>/i)?.[0];
    expect(body).toBeDefined();
    expect(body).not.toMatch(/data-hydrated="true"/);
  });
});

describe('server selector after hydration (browser)', () => {
  test('given /en, choosing Asia once the page has hydrated sets the server cookie to east', async () => {
    const user = await browser.visitor();
    try {
      await user.open('/en');
      expect(await user.hydrated()).toBe('true');
      await user.chooseServer('east');
      expect(await user.cookie('server')).toBe('east');
    } finally {
      await user.close();
    }
  });
});
