import type { Handle } from '@sveltejs/kit';
import { ONE_YEAR } from '$lib/cookies';
import { BASE_LOCALE, LANG_COOKIE, localeFromPath } from '$lib/i18n';
import { defineCustomServerStrategy } from '$lib/paraglide/runtime';
import { paraglideMiddleware } from '$lib/paraglide/server';
import { db } from '$lib/server/db';

// adapter-node emits `sveltekit:shutdown` after SIGTERM/SIGINT once the HTTP server is closed: end the database pool
// too, or its idle connections keep the process alive.
process.on('sveltekit:shutdown', () => {
  void db.$client.end({ timeout: 5 });
});

// The locale is the first path segment; paths outside /<lang> (/api, /health, /) use `en`.
// paraglideMiddleware keeps it per request in AsyncLocalStorage (never a global), without reroute.
defineCustomServerStrategy('custom-path', {
  getLocale: (request) => (request ? localeFromPath(new URL(request.url).pathname) : undefined) ?? BASE_LOCALE,
});

const FORM_TYPES = ['application/x-www-form-urlencoded', 'multipart/form-data', 'text/plain'];

/** Replaces Kit's CSRF origin check: a form POST must come from the host it is posted to (scheme ignored). */
export function crossSiteForm(request: Request, host: string): boolean {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) return false;
  const type = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (!FORM_TYPES.includes(type)) return false;
  try {
    return new URL(request.headers.get('origin') ?? '').host !== host;
  } catch {
    return true;
  }
}

export const handle: Handle = ({ event, resolve }) => {
  if (crossSiteForm(event.request, event.url.host)) {
    return new Response('Cross-site form submissions are forbidden', { status: 403 });
  }
  return paraglideMiddleware(event.request, ({ request, locale }) => {
    event.request = request;
    // The language switch also sets this cookie in the browser, but a click before hydration would miss it:
    // remember the language of every visited page here too.
    const pathLocale = localeFromPath(event.url.pathname);
    if (pathLocale && event.request.method === 'GET' && event.cookies.get(LANG_COOKIE) !== pathLocale) {
      event.cookies.set(LANG_COOKIE, pathLocale, {
        path: '/',
        maxAge: ONE_YEAR,
        sameSite: 'lax',
        httpOnly: false,
        secure: false,
      });
    }
    return resolve(event, {
      transformPageChunk: ({ html }) => html.replace('%paraglide.lang%', locale),
    });
  });
};
