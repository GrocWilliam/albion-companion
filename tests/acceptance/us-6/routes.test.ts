// #6 criteria over HTTP against the built server (BASE_URL from run.sh): the root redirect, /en, /fr and /de.
import { describe, expect, test } from 'bun:test';
import { openPage, visitRoot } from '../support/app.ts';

describe('root redirect to the visitor language', () => {
  test('given Accept-Language fr-FR,fr;q=0.9,en;q=0.8 and no cookie, GET / is a 302 to /fr', async () => {
    expect(await visitRoot({ acceptLanguage: 'fr-FR,fr;q=0.9,en;q=0.8' })).toEqual({ status: 302, location: '/fr' });
  });

  test('given Accept-Language en-US,en;q=0.9, GET / is a 302 to /en', async () => {
    expect(await visitRoot({ acceptLanguage: 'en-US,en;q=0.9' })).toEqual({ status: 302, location: '/en' });
  });

  test('given no Accept-Language header, GET / is a 302 to /en', async () => {
    expect(await visitRoot()).toEqual({ status: 302, location: '/en' });
  });

  test('given Accept-Language de-DE, GET / is a 302 to /en', async () => {
    expect(await visitRoot({ acceptLanguage: 'de-DE' })).toEqual({ status: 302, location: '/en' });
  });

  test('given Accept-Language de;q=1, fr;q=0.5, en;q=0.4, Location is /fr', async () => {
    expect((await visitRoot({ acceptLanguage: 'de;q=1, fr;q=0.5, en;q=0.4' })).location).toBe('/fr');
  });

  test('given cookie lang=en and Accept-Language fr-FR, Location is /en', async () => {
    expect((await visitRoot({ cookie: 'lang=en', acceptLanguage: 'fr-FR' })).location).toBe('/en');
  });

  test('given cookie lang=xx and Accept-Language fr-FR, Location is /fr', async () => {
    expect((await visitRoot({ cookie: 'lang=xx', acceptLanguage: 'fr-FR' })).location).toBe('/fr');
  });

  // Stated in the story's build list: "/ → 302 to /<preferredLocale>, with the incoming query string kept".
  test('given GET /?q=bag&tier=4 with Accept-Language fr-FR, the redirect keeps the query string', async () => {
    expect(await visitRoot({ acceptLanguage: 'fr-FR' }, '/?q=bag&tier=4')).toEqual({
      status: 302,
      location: '/fr?q=bag&tier=4',
    });
  });
});

describe('locale-prefixed pages', () => {
  test('given GET /en, it answers 200 with <html lang="en">', async () => {
    expect(await openPage('/en')).toEqual({ status: 200, htmlLang: 'en' });
  });

  test('given GET /fr, it answers 200 with <html lang="fr">', async () => {
    expect(await openPage('/fr')).toEqual({ status: 200, htmlLang: 'fr' });
  });

  // The locale is per request, never global: concurrent /fr and /en requests each get their own.
  test('given GET /fr and GET /en at the same time, each page keeps its own <html lang>', async () => {
    const [fr, en] = await Promise.all([openPage('/fr'), openPage('/en')]);
    expect(fr.htmlLang).toBe('fr');
    expect(en.htmlLang).toBe('en');
  });

  test('given GET /de, the response is 404', async () => {
    expect((await openPage('/de')).status).toBe(404);
  });
});
