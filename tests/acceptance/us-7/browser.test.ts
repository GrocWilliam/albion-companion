// #7 (browser) criteria: language switch click, server selector persistence, keyboard reach of the header controls.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { visitRoot } from '../support/app.ts';
import { startBrowser } from '../support/browser.ts';

let browser: Awaited<ReturnType<typeof startBrowser>>;
beforeAll(async () => {
  browser = await startBrowser();
});
afterAll(async () => {
  await browser?.close();
});

describe('language switch (browser)', () => {
  test('given /en/builds, clicking the language switch goes to /fr/builds, shows "Armurerie" and sets lang=fr; GET / then redirects to /fr', async () => {
    const user = await browser.visitor();
    try {
      await user.open('/en/builds');
      await user.clickLangSwitch();
      await user.waitForPath('/fr/builds');
      expect(await user.headerText('header-nav-armory')).toBe('Armurerie');
      expect(await user.cookie('lang')).toBe('fr');
      const root = await visitRoot({ acceptLanguage: 'en-US', cookie: 'lang=fr' });
      expect(root.status).toBe(302);
      expect(root.location).toBe('/fr');
    } finally {
      await user.close();
    }
  });
});

describe('server selector (browser)', () => {
  test('given /en with no server cookie it shows Europe; selecting Asia sets server=east and survives a reload', async () => {
    const user = await browser.visitor();
    try {
      await user.open('/en');
      expect(await user.shownServer()).toBe('europe');
      await user.chooseServer('east');
      expect(await user.cookie('server')).toBe('east');
      await user.reload();
      expect(await user.shownServer()).toBe('east');
    } finally {
      await user.close();
    }
  });
});

describe('keyboard (browser)', () => {
  test('given /en, tabbing reaches the logo, the three nav links, the server selector and the language switch', async () => {
    const user = await browser.visitor();
    try {
      await user.open('/en');
      const stops = await user.tabStops(12);
      for (const id of [
        'header-logo',
        'header-nav-armory',
        'header-nav-market',
        'header-nav-forge',
        'header-server-select',
        'header-lang-switch',
      ])
        expect(stops).toContain(id);
    } finally {
      await user.close();
    }
  });
});
