import { json } from '@sveltejs/kit';
import { config } from '$lib/server/config';
import { db } from '$lib/server/db';
import { pricesQuerySchema } from '$lib/server/market/query';
import { getLatestPricesCached } from '$lib/server/market/prices';
import { serverFrom } from '$lib/server/request';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url, cookies }) => {
  const parsed = pricesQuerySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) {
    const message = parsed.error.issues.map((i) => `${i.path.join('.') || 'query'}: ${i.message}`).join('; ');
    return json({ code: 'invalid_query', message: message || 'Invalid query' }, { status: 400 });
  }
  const { items, cities, quality, server } = parsed.data;
  const rows = await getLatestPricesCached(
    db,
    { itemIds: items, cities, quality, server: server ?? serverFrom(cookies) },
    config.STALE_AFTER_HOURS,
    new Date(),
  );
  return json({ items: rows });
};
