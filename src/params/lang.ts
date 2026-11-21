import type { ParamMatcher } from '@sveltejs/kit';
import { isLocale } from '$lib/i18n';

/** `[lang=lang]` route segments: exactly `en` or `fr`. */
export const match = ((param: string) => isLocale(param)) satisfies ParamMatcher;
