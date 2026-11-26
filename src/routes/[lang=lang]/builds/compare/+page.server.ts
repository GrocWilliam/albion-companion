import { db } from '$lib/server/db';
import { getBuilds, loadBuildItems } from '$lib/server/builds/builds';
import { parseCompareQuery } from '$lib/server/builds/query';
import { buildItemPower, buildStats, compareBuilds } from '$lib/calc/build';
import { statLabel, themeLabel } from '$lib/buildLabels';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url }) => {
  const lang = params.lang === 'fr' ? 'fr' : 'en';
  const q = parseCompareQuery(url.searchParams);
  if ('empty' in q) return { error: 'empty' as const };
  if ('error' in q) return { error: 'count' as const };
  try {
    const found = await getBuilds(db, q.ids);
    if (found.length !== new Set(q.ids).size) return { error: 'not_found' as const };
    const bySlug = new Map(found.map((b) => [b.slug, b]));
    const builds = q.ids.map((s) => bySlug.get(s)!);
    const known = await loadBuildItems(
      db,
      builds.flatMap((b) => Object.values(b.slots).map((s) => s.itemId)),
    );
    const columns = builds.map((b) => {
      const lines = Object.entries(b.slots).flatMap(([slot, s]) => {
        const it = known.get(s.itemId);
        return it ? [{ ...it, slot, quality: s.quality }] : [];
      });
      return { itemPower: buildItemPower(lines), stats: buildStats(lines) };
    });
    const rows = compareBuilds(columns, q.ref).map((r) => ({
      ...r,
      label: r.key === 'itemPower' ? null : statLabel(r.key, lang),
      themeLabel: r.theme === null ? null : themeLabel(r.theme, lang),
    }));
    return {
      error: null,
      ref: q.ref,
      columns: builds.map((b) => ({ slug: b.slug, name: b.name })),
      rows,
    };
  } catch (e) {
    console.error('compare failed:', e);
    return { error: 'database_error' as const };
  }
};
