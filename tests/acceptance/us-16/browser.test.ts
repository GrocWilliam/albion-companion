// #16 criteria on the About page in a browser: what it shows in en and fr, and the footer About link.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { clearGameConstants, addGameConstant } from '../support/constants.ts';
import { connect, type Sql } from '../support/db.ts';
import { startBrowser } from '../support/browser.ts';
import {
  aboutPageText,
  aodpCreditLine,
  clickFooterAbout,
  constantsVersionLine,
  disclaimerLine,
  openAbout,
  sourceLinks,
} from '../support/about.ts';

const url = process.env.DATABASE_URL ?? '';
let sql: Sql;
let browser: Awaited<ReturnType<typeof startBrowser>>;

beforeAll(async () => {
  if (!url) throw new Error('DATABASE_URL is not set');
  sql = connect(url);
  browser = await startBrowser();
});
afterAll(async () => {
  await browser?.close();
  await sql?.end({ timeout: 5 });
});
beforeEach(async () => {
  await clearGameConstants(sql);
});

describe('About page (browser)', () => {
  test('given an empty game_constants, when GET /en/about, then the page shows "Game constants: none loaded", "Albion Companion is not affiliated with Sandbox Interactive." and "Market data by the Albion Online Data Project"', async () => {
    const user = await browser.visitor();
    try {
      await openAbout(user, 'en');
      expect(await constantsVersionLine(user)).toBe('Game constants: none loaded');
      expect(await disclaimerLine(user)).toBe('Albion Companion is not affiliated with Sandbox Interactive.');
      expect(await aodpCreditLine(user)).toBe('Market data by the Albion Online Data Project');
    } finally {
      await user.close();
    }
  });

  test('given an empty game_constants, when GET /en/about, then the page links to https://www.albion-online-data.com, https://github.com/ao-data/ao-bin-dumps and https://render.albiononline.com', async () => {
    const user = await browser.visitor();
    try {
      await openAbout(user, 'en');
      const links = await sourceLinks(user);
      expect(links).toContain('https://www.albion-online-data.com');
      expect(links).toContain('https://github.com/ao-data/ao-bin-dumps');
      expect(links).toContain('https://render.albiononline.com');
    } finally {
      await user.close();
    }
  });

  test('given an empty game_constants, when GET /fr/about, then the page shows "Constantes du jeu : aucune chargée" and "Albion Companion n\'est pas affilié à Sandbox Interactive."', async () => {
    const user = await browser.visitor();
    try {
      await openAbout(user, 'fr');
      expect(await constantsVersionLine(user)).toBe('Constantes du jeu : aucune chargée');
      expect(await disclaimerLine(user)).toBe("Albion Companion n'est pas affilié à Sandbox Interactive.");
    } finally {
      await user.close();
    }
  });

  test('given game_constants rows effective 2026-01-15 and 2026-06-01, when GET /en/about, then the page shows "Game constants: 2026-06-01"', async () => {
    await addGameConstant(sql, '2026-06-01');
    await addGameConstant(sql, '2026-01-15');
    const user = await browser.visitor();
    try {
      await openAbout(user, 'en');
      expect(await constantsVersionLine(user)).toBe('Game constants: 2026-06-01');
    } finally {
      await user.close();
    }
  });

  test('given game_constants rows effective 2026-01-15 and 2026-06-01, when GET /fr/about, then the page shows "Constantes du jeu : 2026-06-01"', async () => {
    await addGameConstant(sql, '2026-06-01');
    await addGameConstant(sql, '2026-01-15');
    const user = await browser.visitor();
    try {
      await openAbout(user, 'fr');
      expect(await constantsVersionLine(user)).toBe('Constantes du jeu : 2026-06-01');
    } finally {
      await user.close();
    }
  });

  test('(browser) given /en, when the user clicks the footer About link, then the URL is /en/about', async () => {
    const user = await browser.visitor();
    try {
      await user.open('/en');
      await clickFooterAbout(user);
      await user.waitForPath('/en/about');
      expect(user.path()).toBe('/en/about');
      // The URL alone also matches the 404 page: the About page itself must be there.
      expect(await aboutPageText(user)).not.toBe('');
    } finally {
      await user.close();
    }
  });
});
