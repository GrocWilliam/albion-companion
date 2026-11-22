// #7 criteria checked over HTTP: the shared layout on /<lang> pages, the language switch link, the server cookie, 404.
import { describe, expect, test } from 'bun:test';
import { getPage, hasTestId, hrefOf, selectedServer, serverOptions, textOf, visibleText } from '../support/layout.ts';

describe('GET /en/builds', () => {
  test('the response is 200 with the header links, texts, footer and a link to /en/about', async () => {
    const page = await getPage('/en/builds');
    expect(page.status).toBe(200);
    expect(hrefOf(page, 'header-nav-armory')).toBe('/en/builds');
    expect(hrefOf(page, 'header-nav-market')).toBe('/en/market');
    expect(hrefOf(page, 'header-nav-forge')).toBe('/en/craft');
    expect(hrefOf(page, 'header-logo')).toBe('/en');
    expect(textOf(page, 'header-nav-armory')).toBe('Armory');
    expect(textOf(page, 'header-nav-market')).toBe('Trade Routes');
    expect(textOf(page, 'header-nav-forge')).toBe('Forge');
    expect(textOf(page, 'builds-coming-soon')).toContain('Coming soon');
    expect(textOf(page, 'footer-aodp-credit')).toContain('Market data by the Albion Online Data Project');
    expect(textOf(page, 'footer-disclaimer')).toContain('Albion Companion is not affiliated with Sandbox Interactive.');
    expect(hrefOf(page, 'footer-about-link')).toBe('/en/about');
    expect(textOf(page, 'footer-about-link')).toBe('About');
  });

  test('the server selector offers europe, west and east', async () => {
    const page = await getPage('/en/builds');
    expect(serverOptions(page)).toEqual(['europe', 'west', 'east']);
  });
});

describe('GET /fr/craft', () => {
  test('the response is 200 with the French texts and a link to /fr/about', async () => {
    const page = await getPage('/fr/craft');
    expect(page.status).toBe(200);
    expect(textOf(page, 'header-nav-armory')).toBe('Armurerie');
    expect(textOf(page, 'header-nav-market')).toBe('Routes marchandes');
    expect(textOf(page, 'header-nav-forge')).toBe('Forge');
    expect(hasTestId(page, 'craft-item-input')).toBe(true);
    expect(visibleText(page)).toMatch(/\bObjet\b/);
    expect(textOf(page, 'footer-aodp-credit')).toContain('Données de marché : Albion Online Data Project');
    expect(textOf(page, 'footer-disclaimer')).toContain("Albion Companion n'est pas affilié à Sandbox Interactive.");
    expect(hrefOf(page, 'footer-about-link')).toBe('/fr/about');
    expect(textOf(page, 'footer-about-link')).toBe('À propos');
    expect(hrefOf(page, 'header-nav-forge')).toBe('/fr/craft');
  });
});

describe('the /en/market placeholder', () => {
  test('GET /en/market answers 200 with the shared header', async () => {
    const page = await getPage('/en/market');
    expect(page.status).toBe(200);
    expect(hasTestId(page, 'header-logo')).toBe(true);
  });
});

describe('language switch link', () => {
  test('given GET /en/builds?x=1, its href is /fr/builds?x=1 and its text is FR', async () => {
    const page = await getPage('/en/builds?x=1');
    expect(hrefOf(page, 'header-lang-switch')).toBe('/fr/builds?x=1');
    expect(textOf(page, 'header-lang-switch')).toBe('FR');
  });

  test('given GET /fr/builds?x=1, its href is /en/builds?x=1 and its text is EN', async () => {
    const page = await getPage('/fr/builds?x=1');
    expect(hrefOf(page, 'header-lang-switch')).toBe('/en/builds?x=1');
    expect(textOf(page, 'header-lang-switch')).toBe('EN');
  });
});

describe('server selector and the server cookie', () => {
  test('given no server cookie, europe is selected', async () => {
    expect(selectedServer(await getPage('/en'))).toBe('europe');
  });

  test('given the cookie server=east, east is selected', async () => {
    expect(selectedServer(await getPage('/en', 'server=east'))).toBe('east');
  });

  test('given GET /en with cookie server=mars, the server selector is rendered with europe selected', async () => {
    const page = await getPage('/en', 'server=mars');
    expect(hasTestId(page, 'header-server-select')).toBe(true);
    expect(selectedServer(page)).toBe('europe');
  });
});

describe('error page', () => {
  test('given GET /en/does-not-exist, the response is 404 and shows "Page not found" with the header and footer', async () => {
    const page = await getPage('/en/does-not-exist');
    expect(page.status).toBe(404);
    expect(hasTestId(page, 'error-page')).toBe(true);
    expect(textOf(page, 'error-status')).toContain('404');
    expect(visibleText(page)).toContain('Page not found');
    expect(hasTestId(page, 'header-logo')).toBe(true);
    expect(hasTestId(page, 'footer-disclaimer')).toBe(true);
  });

  test('given GET /fr/does-not-exist, the response is 404 and shows "Page introuvable"', async () => {
    const page = await getPage('/fr/does-not-exist');
    expect(page.status).toBe(404);
    expect(textOf(page, 'error-status')).toContain('404');
    expect(visibleText(page)).toContain('Page introuvable');
  });
});
