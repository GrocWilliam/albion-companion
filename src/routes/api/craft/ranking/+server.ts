import { json } from '@sveltejs/kit';
import { rankingQuerySchema } from '$lib/server/crafting/query';
import { rankCrafts } from '$lib/server/crafting/ranking';
import { config } from '$lib/server/config';
import { db } from '$lib/server/db';
import { serverFrom } from '$lib/server/request';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url, cookies }) => {
  const parsed = rankingQuerySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) {
    const message = parsed.error.issues.map((i) => `${i.path.join('.') || 'query'}: ${i.message}`).join('; ');
    return json({ code: 'invalid_query', message: message || 'Invalid query' }, { status: 400 });
  }
  const { server, ...q } = parsed.data;
  const result = await rankCrafts(db, q, server ?? serverFrom(cookies), new Date(), config.STALE_AFTER_HOURS);
  if (!result.ok) return json({ code: result.code, message: 'Game constants are missing' }, { status: 500 });
  return json({ items: result.items, total: result.total, constantsVersion: result.constantsVersion });
};
