import { db } from '$lib/server/db';
import { updateWatchlist } from '$lib/server/market/watchlist';
import { watchlistWriteLimiter } from '$lib/server/rate-limit';
import { m } from '$lib/paraglide/messages';
import { fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { z } from 'zod';

const actionSchema = z.object({ itemId: z.string().min(1).max(200) });

async function change(event: RequestEvent, apply: (itemId: string) => Parameters<typeof updateWatchlist>[1]) {
  const { request, url, getClientAddress } = event;
  const lang = event.params.lang === 'fr' ? 'fr' : 'en';
  if (!watchlistWriteLimiter.hit(getClientAddress())) {
    return fail(429, { error: m.market_watchlist_rate_limited({}, { locale: lang }) });
  }
  const parsed = actionSchema.safeParse({ itemId: (await request.formData()).get('itemId') });
  if (!parsed.success) return fail(400, { error: m.market_watchlist_unknown_item({}, { locale: lang }) });
  const result = await updateWatchlist(db, apply(parsed.data.itemId));
  if (!result.ok) return fail(400, { error: m.market_watchlist_unknown_item({}, { locale: lang }) });
  // Back to the same page, filters kept; the action marker (`?/track`) is dropped.
  const back = new URLSearchParams();
  for (const [k, v] of url.searchParams) if (!k.startsWith('/')) back.append(k, v);
  const qs = back.toString();
  redirect(303, url.pathname + (qs ? `?${qs}` : ''));
}

export const track = (event: RequestEvent) => change(event, (itemId) => ({ add: [{ itemId, priority: 'normal' }] }));
export const untrack = (event: RequestEvent) => change(event, (itemId) => ({ remove: [itemId] }));
