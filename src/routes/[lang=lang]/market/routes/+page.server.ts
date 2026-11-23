import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { items } from '$lib/server/db/schema';
import { config } from '$lib/server/config';
import { searchItems } from '$lib/server/catalog/items';
import { getPriceGaps, type GapRow } from '$lib/server/market/gaps';
import { gapsQuerySchema } from '$lib/server/market/query';
import { serverFrom } from '$lib/server/request';
import { LOCATIONS } from '../../../../../importer/locations';
import type { PageServerLoad } from './$types';

type View = { kind: 'item' | 'category'; q: string; quality: number; premium: boolean };

export const load: PageServerLoad = async ({ url, params, cookies }) => {
  const lang = params.lang === 'fr' ? 'fr' : 'en';
  const sp = url.searchParams;
  const kind = sp.get('kind') === 'category' ? 'category' : 'item';
  const q = (sp.get('q') ?? '').trim().slice(0, 100);
  const qualityParsed = gapsQuerySchema.shape.quality.safeParse(sp.get('quality') ?? undefined);
  const quality = qualityParsed.success ? qualityParsed.data : 1;
  const premium = sp.get('premium') === '1';
  const view: View = { kind, q, quality, premium };
  const cityNames = Object.fromEntries(LOCATIONS.map((l) => [l.locationId, l.names[lang]]));
  const base = {
    view,
    cityNames,
    now: Date.now(),
    rows: [] as GapRow[],
    error: null as string | null,
    searched: false,
  };
  if (q === '') return base;
  try {
    let query;
    if (kind === 'category') {
      query = { category: q };
    } else {
      const [exact] = await db
        .select({ id: items.itemId })
        .from(items)
        .where(eq(items.itemId, q.toUpperCase()))
        .limit(1);
      let id = exact?.id;
      if (!id) {
        const found = await searchItems(db, { q, lang, limit: 1, offset: 0 });
        id = found.items[0]?.id;
      }
      if (!id) return { ...base, searched: true };
      query = { item: id };
    }
    const parsed = gapsQuerySchema.parse({
      ...query,
      quality,
      premium: premium ? '1' : '0',
      lang,
      limit: 100,
      offset: 0,
    });
    const now = new Date();
    const result = await getPriceGaps(db, parsed, serverFrom(cookies), now, config.STALE_AFTER_HOURS);
    if (!result.ok) return { ...base, searched: true, error: result.code, now: now.getTime() };
    return { ...base, searched: true, rows: result.items, now: now.getTime() };
  } catch (error) {
    console.error('trade routes failed:', error);
    return { ...base, searched: true, error: 'db_unavailable' };
  }
};
