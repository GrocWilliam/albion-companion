import { json } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { historyQuerySchema } from '$lib/server/market/query';
import { getHistory } from '$lib/server/market/history';
import { serverFrom } from '$lib/server/request';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url, cookies }) => {
  const parsed = historyQuerySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) {
    const message = parsed.error.issues.map((i) => `${i.path.join('.') || 'query'}: ${i.message}`).join('; ');
    return json({ code: 'invalid_query', message: message || 'Invalid query' }, { status: 400 });
  }
  const { item, city, quality, scale, from, to, server } = parsed.data;
  const points = await getHistory(db, {
    itemId: item,
    city,
    quality,
    scale,
    from,
    to,
    server: server ?? serverFrom(cookies),
  });
  return json({ points });
};
