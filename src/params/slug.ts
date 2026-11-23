import type { ParamMatcher } from '@sveltejs/kit';

/** `[slug=slug]` route segments: a build slug, 8 characters [A-Za-z0-9]. */
export const match = ((param: string) => /^[A-Za-z0-9]{8}$/.test(param)) satisfies ParamMatcher;
