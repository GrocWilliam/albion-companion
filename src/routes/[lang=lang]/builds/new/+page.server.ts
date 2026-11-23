import { CITY_IDS } from '$lib/server/market/query';
import { config } from '$lib/server/config';
import { db } from '$lib/server/db';
import { getItemNames, searchItems, type ItemSummary } from '$lib/server/catalog/items';
import { createBuild, loadBuildItems } from '$lib/server/builds/builds';
import { buildBodySchema, dropInvalidSlots, parseEditorQuery } from '$lib/server/builds/query';
import { getBuildSheet } from '$lib/server/builds/sheet';
import { serverFrom } from '$lib/server/request';
import { pingDb } from '$lib/server/shell/health';
import { buildWriteLimiter } from '$lib/server/rate-limit';
import { fail, isRedirect, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';

const SEARCH_LIMIT = 20;
type Sheet = Awaited<ReturnType<typeof getBuildSheet>>;

export const load: PageServerLoad = async ({ url, params, cookies }) => {
  const lang = params.lang === 'fr' ? 'fr' : 'en';
  const state = parseEditorQuery(url.searchParams);
  let names: Record<string, string> = {};
  let twoHandedMain = false;
  let results: (ItemSummary & { twoHanded: boolean })[] = [];
  let sheet: Sheet | null = null;
  let error: string | null = null;
  try {
    // An empty editor runs no query: check the database so that its failure still shows the error panel.
    if (Object.keys(state.slots).length === 0 && !state.pick && !(await pingDb(db))) throw new Error('database down');
    const known = await loadBuildItems(
      db,
      Object.values(state.slots).map((s) => s.itemId),
    );
    state.slots = dropInvalidSlots(state.slots, known);
    const main = state.slots.mainhand;
    twoHandedMain = !!main && known.get(main.itemId)?.twoHanded === true;
    // The off hand cannot be searched while a two-handed main hand is equipped.
    if (state.pick === 'offhand' && twoHandedMain) state.pick = null;
    if (state.pick) {
      const found = await searchItems(db, {
        slot: state.pick,
        q: state.pq || undefined,
        tier: state.ptier ?? undefined,
        enchantment: state.pench ?? undefined,
        lang,
        limit: SEARCH_LIMIT,
        offset: 0,
      });
      const facts = await loadBuildItems(
        db,
        found.items.map((i) => i.id),
      );
      results = found.items.map((i) => ({ ...i, twoHanded: facts.get(i.id)?.twoHanded === true }));
    }
    names = await getItemNames(
      db,
      Object.values(state.slots).map((s) => s.itemId),
      lang,
    );
    sheet = await getBuildSheet(
      db,
      { server: serverFrom(cookies), slots: state.slots },
      { city: state.city, now: new Date(), staleAfterHours: config.STALE_AFTER_HOURS },
    );
  } catch (e) {
    console.error('build editor failed:', e);
    error = 'database_error';
  }
  return { state, names, twoHandedMain, results, sheet, error, cities: CITY_IDS };
};

const SAVE_ERRORS: Record<string, number> = { invalid_body: 400 };

export const actions: Actions = {
  save: async ({ request, url, params, cookies, getClientAddress }) => {
    if (!buildWriteLimiter.hit(getClientAddress())) return fail(429, { code: 'rate_limited' });
    const state = parseEditorQuery(url.searchParams);
    const form = await request.formData();
    const parsed = buildBodySchema.safeParse({
      name: form.get('name'),
      server: serverFrom(cookies),
      slots: state.slots,
    });
    if (!parsed.success) return fail(SAVE_ERRORS.invalid_body, { code: 'invalid_body' });
    try {
      const r = await createBuild(db, parsed.data, parsed.data.server);
      if (!r.ok) return fail(SAVE_ERRORS[r.code] ?? 400, { code: r.code });
      redirect(303, `/${params.lang === 'fr' ? 'fr' : 'en'}/builds/${r.slug}?saved=1`);
    } catch (e) {
      if (isRedirect(e)) throw e;
      console.error('build save failed:', e);
      return fail(400, { code: 'database_error' });
    }
  },
};
