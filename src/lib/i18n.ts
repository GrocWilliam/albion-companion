// Locale helpers shared by the server hooks, the root redirect and (later) the language switcher.
// Pure functions: no Paraglide runtime import, so they run anywhere (server, client, bun test).

export const LOCALES = ['en', 'fr'] as const;
export type Locale = (typeof LOCALES)[number];
export const BASE_LOCALE: Locale = 'en';
/** Cookie holding the visitor's explicit language choice; it wins over Accept-Language on `/`. */
export const LANG_COOKIE = 'lang';

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/** The locale named by the first segment of `pathname` (`/fr/market` → `fr`), or undefined. */
export function localeFromPath(pathname: string): Locale | undefined {
  const first = pathname.split('/')[1];
  return isLocale(first) ? first : undefined;
}

/**
 * `path` under `locale`: replaces the leading locale segment, or adds one, and keeps the query.
 * localizePath('/en/market', '?q=bag&tier=4', 'fr') → '/fr/market?q=bag&tier=4'.
 */
export function localizePath(path: string, search: string, locale: Locale): string {
  const segments = path.split('/').filter((segment) => segment !== '');
  if (isLocale(segments[0])) segments.shift();
  const rest = segments.join('/');
  const query = search === '' || search === '?' ? '' : search.startsWith('?') ? search : `?${search}`;
  return `/${locale}${rest ? `/${rest}` : ''}${query}`;
}

type Weighted = { locale: Locale; q: number; index: number };

/** Parses `Accept-Language` into the en/fr entries it names, best first (ties keep header order). */
function acceptedLocales(header: string): Locale[] {
  const found: Weighted[] = [];
  header.split(',').forEach((part, index) => {
    const [tag = '', ...params] = part.trim().split(';');
    const primary = tag.trim().toLowerCase().split('-')[0];
    if (!isLocale(primary)) return;
    let q = 1;
    for (const param of params) {
      const [name, value] = param.split('=').map((s) => s.trim());
      if (name?.toLowerCase() === 'q') {
        const parsed = Number(value);
        q = value !== undefined && value !== '' && Number.isFinite(parsed) ? parsed : 0;
      }
    }
    if (q > 0) found.push({ locale: primary, q, index });
  });
  return found.sort((a, b) => b.q - a.q || a.index - b.index).map((w) => w.locale);
}

/** The visitor's language: a valid `lang` cookie, else the best en/fr Accept-Language entry, else `en`. */
export function preferredLocale(acceptLanguage: string | null | undefined, cookie: string | null | undefined): Locale {
  if (isLocale(cookie)) return cookie;
  return acceptedLocales(acceptLanguage ?? '')[0] ?? BASE_LOCALE;
}
