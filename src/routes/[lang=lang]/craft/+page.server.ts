import { db } from '$lib/server/db';
import { getItemNames, searchItems, type ItemSummary } from '$lib/server/catalog/items';
import { parseCraftPageQuery } from '$lib/server/crafting/query';
import { evaluateCraftRequest } from '$lib/server/crafting/evaluate';
import type { CraftNode, CraftResult } from '$lib/calc/craft';
import { serverFrom } from '$lib/server/request';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, params, cookies }) => {
  const lang = params.lang === 'fr' ? 'fr' : 'en';
  const q = parseCraftPageQuery(url.searchParams);
  const { choices, craftIds, ...rest } = q;
  const form = { ...rest, craft: craftIds.join(',') };
  let result: CraftResult | null = null;
  let names: Record<string, string> = {};
  let candidates: ItemSummary[] | null = null;
  let error: string | null = null;
  if (q.item) {
    try {
      const out = await evaluateCraftRequest(
        db,
        {
          itemId: q.item,
          batches: q.batches,
          craftCity: q.craftCity,
          buyCity: q.buyCity,
          sellCity: q.sellCity,
          focus: q.focus,
          premium: q.premium,
          buyStrategy: q.buy,
          sellStrategy: q.sell,
          stationUsageFee: q.fee,
          choices,
        },
        serverFrom(cookies),
        new Date(),
      );
      if (out.ok) {
        result = out.result;
        const ids = new Set<string>([out.result.itemId, ...out.result.warnings.map((w) => w.itemId)]);
        const walk = (n: CraftNode) => {
          ids.add(n.itemId);
          n.children.forEach(walk);
        };
        walk(out.result.tree);
        for (const r of out.result.shoppingList) ids.add(r.itemId);
        names = await getItemNames(db, [...ids], lang);
      } else if (out.code === 'recipe_not_found') {
        candidates = (await searchItems(db, { q: q.item, craftable: true, limit: 20, offset: 0, lang })).items;
      } else {
        error = out.code;
      }
    } catch (e) {
      console.error('craft page failed:', e);
      error = 'database_error';
    }
  }
  return { form, result, names, candidates, error };
};
