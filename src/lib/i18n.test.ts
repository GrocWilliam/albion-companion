import { describe, expect, test } from 'bun:test';
import { isLocale, localeFromPath, localizePath, preferredLocale } from './i18n';
import { match } from '../params/lang';

describe('localizePath', () => {
  test('replaces the leading locale and keeps the query', () => {
    expect(localizePath('/en/market', '?q=bag&tier=4', 'fr')).toBe('/fr/market?q=bag&tier=4');
    expect(localizePath('/fr', '', 'en')).toBe('/en');
    expect(localizePath('/fr/', '', 'en')).toBe('/en');
  });

  test('adds a locale to a path without one', () => {
    expect(localizePath('/market', '', 'fr')).toBe('/fr/market');
    expect(localizePath('/', '?q=1', 'fr')).toBe('/fr?q=1');
    expect(localizePath('', '', 'en')).toBe('/en');
  });

  test('does not take a non-locale segment for a locale', () => {
    expect(localizePath('/de/market', '', 'fr')).toBe('/fr/de/market');
    expect(localizePath('/english', '', 'fr')).toBe('/fr/english');
  });

  test('accepts a query without its leading ?', () => {
    expect(localizePath('/en', 'q=bag', 'fr')).toBe('/fr?q=bag');
    expect(localizePath('/en', '?', 'fr')).toBe('/fr');
  });
});

describe('preferredLocale', () => {
  test('a valid lang cookie wins', () => {
    expect(preferredLocale('fr-FR', 'en')).toBe('en');
    expect(preferredLocale('en', 'fr')).toBe('fr');
  });

  test('an invalid cookie falls back to Accept-Language', () => {
    expect(preferredLocale('fr-FR', 'xx')).toBe('fr');
    expect(preferredLocale('fr-FR', '')).toBe('fr');
  });

  test('the highest-q en or fr entry wins', () => {
    expect(preferredLocale('fr-FR,fr;q=0.9,en;q=0.8', undefined)).toBe('fr');
    expect(preferredLocale('en-US,en;q=0.9', undefined)).toBe('en');
    expect(preferredLocale('de;q=1, fr;q=0.5, en;q=0.4', undefined)).toBe('fr');
    expect(preferredLocale('en;q=0.3, FR-ca;q=0.7', null)).toBe('fr');
  });

  test('equal weights keep the header order; q=0 and malformed q exclude the entry', () => {
    expect(preferredLocale('en, fr', undefined)).toBe('en');
    expect(preferredLocale('fr;q=0, en;q=0.1', undefined)).toBe('en');
    expect(preferredLocale('fr;q=abc', undefined)).toBe('en');
  });

  test('defaults to en', () => {
    expect(preferredLocale(undefined, undefined)).toBe('en');
    expect(preferredLocale('', undefined)).toBe('en');
    expect(preferredLocale('de-DE', undefined)).toBe('en');
    expect(preferredLocale('*', undefined)).toBe('en');
  });
});

describe('locale matching', () => {
  test('isLocale and the [lang=lang] matcher accept exactly en and fr', () => {
    for (const value of ['en', 'fr']) expect(match(value)).toBe(true);
    for (const value of ['de', 'EN', 'fr-FR', '', 'enn']) expect(match(value)).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });

  test('localeFromPath reads the first segment only', () => {
    expect(localeFromPath('/fr/market')).toBe('fr');
    expect(localeFromPath('/en')).toBe('en');
    expect(localeFromPath('/api/items')).toBeUndefined();
    expect(localeFromPath('/market/fr')).toBeUndefined();
    expect(localeFromPath('/')).toBeUndefined();
  });
});
