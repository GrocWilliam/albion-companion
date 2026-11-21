import type { Handle } from '@sveltejs/kit';
import { BASE_LOCALE, localeFromPath } from '$lib/i18n';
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

export const handle: Handle = ({ event, resolve }) =>
  paraglideMiddleware(event.request, ({ request, locale }) => {
    event.request = request;
    return resolve(event, {
      transformPageChunk: ({ html }) => html.replace('%paraglide.lang%', locale),
    });
  });
