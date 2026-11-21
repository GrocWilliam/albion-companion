import { freshnessSchema } from '$lib/freshness';
import type { PageLoad } from './$types';

// The one page that reads /api: data freshness, through SvelteKit's fetch.
export const load: PageLoad = async ({ fetch }) => {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return { lastImportAt: null };
    const parsed = freshnessSchema.safeParse(await res.json());
    return { lastImportAt: parsed.success ? parsed.data.lastImportAt : null };
  } catch {
    return { lastImportAt: null };
  }
};
