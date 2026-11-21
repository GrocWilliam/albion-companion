import { BASE_LOCALE, localeFromPath } from '$lib/i18n';
import { defineCustomClientStrategy } from '$lib/paraglide/runtime';

// In the browser the locale is the first segment of the current path, as on the server.
defineCustomClientStrategy('custom-path', {
  getLocale: () => localeFromPath(window.location.pathname) ?? BASE_LOCALE,
  // Switching language is a navigation to the localized path (localizePath), never a stored state.
  setLocale: () => {},
});
