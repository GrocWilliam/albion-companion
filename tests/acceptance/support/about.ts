// The About page (/<lang>/about) in a browser: where to open it and what each block shows.
// Actions and reads only: the expected texts stay in the frozen tests.
import type { Visitor } from './browser.ts';

/** Opens the About page in `lang` (en | fr). */
export const openAbout = (v: Visitor, lang: 'en' | 'fr') => v.open(`/${lang}/about`);

/** Clicks the About link of the footer (on whatever page is open). */
export const clickFooterAbout = (v: Visitor) => v.click('footer-about-link');

/** The About page's Sources block text (non-empty once the About page, not a 404 at its URL, is shown). */
export const aboutPageText = (v: Visitor) => v.textOf('about-sources');

/** The Sources block: hrefs of its links. */
export const sourceLinks = (v: Visitor) => v.hrefsIn('about-sources');

/** The AODP credit line of the About page. */
export const aodpCreditLine = (v: Visitor) => v.textOf('about-aodp-credit');

/** The non-affiliation notice of the About page. */
export const disclaimerLine = (v: Visitor) => v.textOf('about-disclaimer');

/** The constants version line of the About page. */
export const constantsVersionLine = (v: Visitor) => v.textOf('about-constants-version');
