// The sheet of a saved build: item power, stats and cost in one city. All numbers come from lib/calc.
import { buildCost, buildItemPower, buildStats, type CostLine } from '../../calc/build';
import type { Slot } from '../../calc/buildFields';
import type { Server } from '../../servers';
import type { Db } from '../db';
import { getLatestPricesCached } from '../market/prices';
import { loadBuildItems } from './builds';
import type { BuildSlots } from './query';

export async function getBuildSheet(
  db: Db,
  build: { server: Server; slots: BuildSlots },
  opts: { city: string; now: Date; staleAfterHours: number },
) {
  const entries = Object.entries(build.slots).filter((e): e is [Slot, NonNullable<(typeof e)[1]>] => !!e[1]);
  const known = await loadBuildItems(
    db,
    entries.map(([, s]) => s.itemId),
  );
  const filled = entries.flatMap(([slot, s]) => {
    const item = known.get(s.itemId);
    return item ? [{ slot, itemId: s.itemId, quality: s.quality, item }] : [];
  });

  const prices = new Map<string, { price: number | null; date: string | null }>();
  for (const quality of new Set(filled.map((f) => f.quality))) {
    const rows = await getLatestPricesCached(
      db,
      {
        itemIds: filled.filter((f) => f.quality === quality).map((f) => f.itemId),
        cities: [opts.city],
        quality,
        server: build.server,
      },
      opts.staleAfterHours,
      opts.now,
    );
    for (const r of rows)
      prices.set(`${quality}\u0000${r.itemId}`, { price: r.sellPriceMin, date: r.sellPriceMinDate });
  }

  const lines: CostLine[] = filled.map((f) => {
    const p = prices.get(`${f.quality}\u0000${f.itemId}`);
    return { slot: f.slot, itemId: f.itemId, price: p?.price ?? null, date: p?.date ?? null };
  });
  return {
    itemPower: buildItemPower(
      filled.map((f) => ({
        slot: f.slot,
        tier: f.item.tier,
        enchantment: f.item.enchantment,
        quality: f.quality,
        twoHanded: f.item.twoHanded,
      })),
    ),
    stats: buildStats(filled.map((f) => ({ slot: f.slot, twoHanded: f.item.twoHanded, values: f.item.values }))),
    cost: buildCost(lines, opts.now, opts.staleAfterHours),
  };
}
