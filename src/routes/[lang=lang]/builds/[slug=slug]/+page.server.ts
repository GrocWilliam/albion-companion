import { error } from '@sveltejs/kit';
import { config } from '$lib/server/config';
import { db } from '$lib/server/db';
import { getItemNames } from '$lib/server/catalog/items';
import { getBuild, type Build } from '$lib/server/builds/builds';
import { getBuildSheet } from '$lib/server/builds/sheet';
import { CITY_IDS } from '$lib/server/market/query';
import type { PageServerLoad } from './$types';

type Sheet = Awaited<ReturnType<typeof getBuildSheet>>;

export const load: PageServerLoad = async ({ params, url, request }) => {
  const lang = params.lang === 'fr' ? 'fr' : 'en';
  const asked = url.searchParams.get('city') ?? '';
  const city = CITY_IDS.includes(asked) ? asked : 'Caerleon';
  // adapter-node assumes https without ORIGIN: take the scheme from the proxy header, else plain http.
  const proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() === 'https' ? 'https' : 'http';
  const origin = `${proto}://${url.host}`;
  let build: Build | null = null;
  let names: Record<string, string> = {};
  let sheet: Sheet | null = null;
  let failed = false;
  try {
    build = await getBuild(db, params.slug);
    if (build) {
      names = await getItemNames(
        db,
        Object.values(build.slots).map((s) => s.itemId),
        lang,
      );
      sheet = await getBuildSheet(
        db,
        { server: build.server, slots: build.slots },
        { city, now: new Date(), staleAfterHours: config.STALE_AFTER_HOURS },
      );
    }
  } catch (e) {
    console.error('saved build failed:', e);
    failed = true;
  }
  if (!failed && !build) error(404, 'Build not found');
  return {
    slug: params.slug,
    build: build && { name: build.name, slots: build.slots },
    names,
    sheet,
    city,
    cities: CITY_IDS,
    origin,
    saved: url.searchParams.get('saved') === '1',
    error: failed ? 'database_error' : null,
  };
};
