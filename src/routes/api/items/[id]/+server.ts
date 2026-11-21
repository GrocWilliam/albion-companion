import { json } from '@sveltejs/kit';
import { z } from 'zod';
import { db } from '$lib/server/db';
import { getItem } from '$lib/server/catalog/items';
import type { RequestHandler } from './$types';

const sheetQuerySchema = z.object({ lang: z.enum(['en', 'fr']).default('en') });

export const GET: RequestHandler = async ({ url, params }) => {
  const parsed = sheetQuerySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) {
    const message = parsed.error.issues.map((i) => `${i.path.join('.') || 'query'}: ${i.message}`).join('; ');
    return json({ code: 'invalid_query', message: message || 'Invalid query' }, { status: 400 });
  }
  const sheet = await getItem(db, params.id, parsed.data.lang);
  if (!sheet) return json({ code: 'item_not_found', message: 'Item not found' }, { status: 404 });
  return json(sheet);
};
