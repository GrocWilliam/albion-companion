// Test fixture for the ranking load test: a large category on a migrated db that holds the fixture import.
// Writes the tables directly (allowed on a throwaway db by docs/architecture.md).
import postgres from 'postgres';

const CITIES = ['Bridgewatch', 'Caerleon', 'Fort Sterling', 'Lymhurst', 'Martlock', 'Thetford', 'Brecilien'];

export async function seedRanking(
  url: string,
  { count, category, server = 'europe' }: { count: number; category: string; server?: string },
): Promise<void> {
  const sql = postgres(url, { onnotice: () => {}, max: 1 });
  try {
    await sql.begin(async (tx) => {
      const pool = await tx<{ item_id: string }[]>`
        select item_id from items where category is distinct from ${category} order by item_id limit 12`;
      if (pool.length < 3) throw new Error('the fixture import must hold at least 3 items');
      const resources = pool.map((r) => r.item_id);
      const ids = Array.from({ length: count }, (_, i) => `T4_LOAD_${i}`);
      const names = ids.map((id) => JSON.stringify({ en: id, fr: id }));
      const search = ids.map((id) => JSON.stringify({ en: id.toLowerCase(), fr: id.toLowerCase() }));
      await tx`
        insert into items (item_id, tier, enchantment, category, subcategory, names, search_names)
        select id, 4, 0, ${category}, ${category}, n::jsonb, s::jsonb
        from unnest(${ids}::text[], ${names}::text[], ${search}::text[]) as t(id, n, s)
        on conflict do nothing`;
      const recipeRows = ids.map((id, i) => {
        const n = 2 + (i % 2);
        return JSON.stringify(
          Array.from({ length: n }, (_, k) => ({ item_id: resources[(i + k) % resources.length], count: 1 + k })),
        );
      });
      await tx`
        insert into recipes (item_id, variant, resources, output_count)
        select id, 0, r::jsonb, 1 from unnest(${ids}::text[], ${recipeRows}::text[]) as t(id, r)
        on conflict do nothing`;
      const priced = [...ids, ...resources];
      for (const city of CITIES) {
        await tx`
          insert into price_snapshots (item_id, location_id, quality, server, sell_price_min, sell_price_min_date,
            sell_price_max, sell_price_max_date, buy_price_min, buy_price_min_date, buy_price_max, buy_price_max_date,
            fetched_at)
          select id, ${city}, 1, ${server},
            1000 + (hashtext(id) % 500 + 500) % 500, now(), 1500 + (hashtext(id) % 500 + 500) % 500, now(),
            500, now(), 900 + (hashtext(id) % 300 + 300) % 300, now(), now()
          from unnest(${priced}::text[]) as t(id)
          on conflict do nothing`;
        await tx`
          insert into price_history (item_id, location_id, quality, server, ts, scale, avg_price, item_count)
          select id, ${city}, 1, ${server}, date_trunc('day', now()), 24, 1200, 50
          from unnest(${priced}::text[]) as t(id)
          on conflict do nothing`;
      }
    });
  } finally {
    await sql.end({ timeout: 5 });
  }
}
