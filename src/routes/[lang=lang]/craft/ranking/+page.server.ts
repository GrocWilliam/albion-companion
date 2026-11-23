import { config } from '$lib/server/config';
import { listCategories } from '$lib/server/catalog/items';
import { db } from '$lib/server/db';
import { parseRankingPageQuery } from '$lib/server/crafting/query';
import { rankCrafts, type RankingRow } from '$lib/server/crafting/ranking';
import { serverFrom } from '$lib/server/request';
import type { PageServerLoad } from './$types';

const PAGE_SIZE = 20;

export const load: PageServerLoad = async ({ url, params, cookies }) => {
  const lang = params.lang === 'fr' ? 'fr' : 'en';
  const form = parseRankingPageQuery(url.searchParams);
  let categories: string[] = [];
  let rows: RankingRow[] = [];
  let total = 0;
  let error: string | null = null;
  try {
    categories = (await listCategories(db)).map((c) => c.category);
    if (form.category !== '') {
      const result = await rankCrafts(
        db,
        {
          category: form.category,
          craftCity: form.craftCity,
          sort: form.sort,
          focus: form.focus,
          premium: form.premium,
          buyStrategy: form.buyStrategy,
          sellStrategy: form.sellStrategy,
          offset: form.offset,
          limit: PAGE_SIZE,
          lang,
        },
        serverFrom(cookies),
        new Date(),
        config.STALE_AFTER_HOURS,
      );
      if (result.ok) {
        rows = result.items;
        total = result.total;
      } else {
        error = result.code;
      }
    }
  } catch (e) {
    console.error('craft ranking failed:', e);
    error = 'database_error';
  }
  return { form, categories, rows, total, error, pageSize: PAGE_SIZE };
};
