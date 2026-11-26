import { db } from '$lib/server/db';
import { listCategories, searchItems } from '$lib/server/catalog/items';
import { itemsQuerySchema } from '$lib/server/catalog/query';
import { getWatchlist, type WatchedItem } from '$lib/server/market/watchlist';
import { track, untrack } from '$lib/server/market/watch-actions';
import type { Actions, PageServerLoad } from './$types';

const FILTERS = ['q', 'tier', 'enchantment', 'category'] as const;

// An invalid filter value is treated as unset, the others are kept.
function parseFilters(params: URLSearchParams, lang: 'en' | 'fr') {
  const picked: Record<string, string> = {};
  for (const key of FILTERS) {
    const value = params.get(key);
    if (value === null || value === '') continue;
    if (itemsQuerySchema.safeParse({ [key]: value }).success) picked[key] = value;
  }
  return itemsQuerySchema.parse({ ...picked, lang, limit: 20, offset: 0 });
}

export const load: PageServerLoad = async ({ url, params }) => {
  const lang = params.lang === 'fr' ? 'fr' : 'en';
  const query = parseFilters(url.searchParams, lang);
  // The page still renders (empty) when the database is unreachable: the shared layout must keep working.
  let failed = false;
  const [result, categories, watchlist] = await Promise.all([
    searchItems(db, query),
    listCategories(db),
    getWatchlist(db, lang),
  ]).catch((error) => {
    console.error('market search failed:', error);
    failed = true;
    return [{ items: [], total: 0 }, [], [] as WatchedItem[]] as const;
  });
  return {
    failed,
    watchlist,
    items: result.items,
    total: result.total,
    categories: categories.map((c) => c.category),
    filters: {
      q: query.q ?? '',
      tier: query.tier?.toString() ?? '',
      enchantment: query.enchantment?.toString() ?? '',
      category: query.category ?? '',
    },
  };
};

export const actions: Actions = { track, untrack };
