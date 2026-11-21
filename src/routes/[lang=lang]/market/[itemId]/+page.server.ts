import { isStale } from '$lib/age';
import { error } from '@sveltejs/kit';
import { config } from '$lib/server/config';
import { db } from '$lib/server/db';
import { getItem } from '$lib/server/catalog/items';
import { getLatestPricesCached } from '$lib/server/market/prices';
import { isWatched } from '$lib/server/market/watchlist';
import { serverFrom } from '$lib/server/request';
import { locations } from '$lib/server/db/schema';
import { track, untrack } from '$lib/server/market/watch-actions';
import type { Actions, PageServerLoad } from './$types';

const CITY_ORDER = [
  'Black Market',
  'Bridgewatch',
  'Brecilien',
  'Caerleon',
  'Fort Sterling',
  'Lymhurst',
  'Martlock',
  'Thetford',
];

const pick = <T extends string>(value: string | null, allowed: readonly T[], fallback: T): T =>
  (allowed as readonly string[]).includes(value ?? '') ? (value as T) : fallback;

export const load: PageServerLoad = async ({ params, url, cookies }) => {
  const lang = params.lang === 'fr' ? 'fr' : 'en';
  const item = await getItem(db, params.itemId, lang);
  if (!item) error(404, 'Item not found');
  const quality = Number(pick(url.searchParams.get('quality'), ['1', '2', '3', '4', '5'], '1'));
  const period = pick(url.searchParams.get('period'), ['24h', '7d', '30d'], '7d');
  const scale = Number(pick(url.searchParams.get('scale'), ['1', '6', '24'], '6'));
  const [rows, locs, watched] = await Promise.all([
    getLatestPricesCached(
      db,
      { itemIds: [item.id], cities: CITY_ORDER, quality, server: serverFrom(cookies) },
      config.STALE_AFTER_HOURS,
      new Date(),
    ),
    db.select().from(locations),
    isWatched(db, item.id),
  ]);
  const names = new Map(locs.map((l) => [l.locationId, l.names[lang] ?? l.locationId]));
  const byCity = new Map(rows.map((r) => [r.locationId, r]));
  const now = new Date();
  const prices = CITY_ORDER.map((city) => {
    const r = byCity.get(city);
    const cell = (value: number | null | undefined, date: string | null | undefined) => ({
      value: value ?? null,
      date: value == null ? null : (date ?? null),
      stale: value != null && isStale(date ?? null, config.STALE_AFTER_HOURS, now),
    });
    return {
      city,
      name: names.get(city) ?? city,
      sell: cell(r?.sellPriceMin, r?.sellPriceMinDate),
      buy: cell(r?.buyPriceMax, r?.buyPriceMaxDate),
    };
  });
  return { item, prices, quality, period, scale, watched, now: now.toISOString() };
};

export const actions: Actions = { track, untrack };
