import { redirect } from '@sveltejs/kit';
import { LANG_COOKIE, localizePath, preferredLocale } from '$lib/i18n';
import type { PageServerLoad } from './$types';

// `/` has no content of its own: send the visitor to their language, keeping the query string.
export const load: PageServerLoad = ({ request, cookies, url, setHeaders }) => {
  const locale = preferredLocale(request.headers.get('accept-language'), cookies.get(LANG_COOKIE));
  setHeaders({ vary: 'Accept-Language, Cookie' });
  redirect(302, localizePath('/', url.search, locale));
};
