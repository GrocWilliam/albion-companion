import { json } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { searchItems } from '$lib/server/catalog/items';
import { itemsQuerySchema } from '$lib/server/catalog/query';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
  const parsed = itemsQuerySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) {
    const message = parsed.error.issues.map((i) => `${i.path.join('.') || 'query'}: ${i.message}`).join('; ');
    return json({ code: 'invalid_query', message: message || 'Invalid query' }, { status: 400 });
  }
  return json(await searchItems(db, parsed.data));
};
