import { json } from '@sveltejs/kit';
import { z } from 'zod';
import { db } from '$lib/server/db';
import { getWatchlist, updateWatchlist } from '$lib/server/market/watchlist';
import { watchlistWriteLimiter } from '$lib/server/rate-limit';
import type { RequestHandler } from './$types';

const getQuerySchema = z.object({ lang: z.enum(['en', 'fr']).default('en') });

const bodySchema = z
  .object({
    add: z
      .array(z.object({ itemId: z.string().min(1), priority: z.enum(['high', 'normal', 'low']).optional() }))
      .max(100)
      .optional(),
    remove: z.array(z.string().min(1)).max(100).optional(),
  })
  .refine((b) => (b.add?.length ?? 0) + (b.remove?.length ?? 0) > 0, { message: 'add or remove must not be empty' })
  .refine((b) => !b.add?.some((a) => b.remove?.includes(a.itemId)), { message: 'an id is in both add and remove' });

const describe = (e: z.ZodError, fallback: string) =>
  e.issues.map((i) => `${i.path.join('.') || fallback}: ${i.message}`).join('; ') || 'Invalid input';

export const GET: RequestHandler = async ({ url }) => {
  const parsed = getQuerySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) {
    return json({ code: 'invalid_query', message: describe(parsed.error, 'query') }, { status: 400 });
  }
  return json({ items: await getWatchlist(db, parsed.data.lang) });
};

export const PUT: RequestHandler = async ({ request, url, getClientAddress }) => {
  if (!watchlistWriteLimiter.hit(getClientAddress())) {
    return json({ code: 'rate_limited', message: 'Too many watchlist changes, try again later' }, { status: 429 });
  }
  const query = getQuerySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!query.success) {
    return json({ code: 'invalid_query', message: describe(query.error, 'query') }, { status: 400 });
  }
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ code: 'invalid_body', message: 'Body must be valid JSON' }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return json({ code: 'invalid_body', message: describe(parsed.error, 'body') }, { status: 400 });
  }
  const result = await updateWatchlist(db, parsed.data);
  if (!result.ok) {
    return json({ code: 'unknown_item', message: `Unknown items: ${result.ids.join(', ')}` }, { status: 400 });
  }
  return json({ items: await getWatchlist(db, 'en') });
};
