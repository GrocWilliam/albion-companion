import { error } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { getItem } from '$lib/server/catalog/items';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
  const item = await getItem(db, params.itemId, params.lang === 'fr' ? 'fr' : 'en');
  if (!item) error(404, 'Item not found');
  return { item };
};
