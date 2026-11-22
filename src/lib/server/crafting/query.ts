// Zod schema of the POST /api/craft/evaluate body (CraftInput without `now`, plus an optional server).
import { z } from 'zod';
import { LOCATIONS } from '../../../../importer/locations';
import { SERVERS } from '../../servers';

const ALL_CITIES = LOCATIONS.map((l) => l.locationId) as [string, ...string[]];
const CRAFTING_CITIES = LOCATIONS.filter((l) => l.isCraftingCity).map((l) => l.locationId) as [string, ...string[]];
const strategy = z.enum(['instant', 'order']).default('instant');

/** Body of an evaluate request; unknown keys (e.g. `now`) are dropped. */
export const craftBodySchema = z
  .object({
    itemId: z.string().min(1).max(200),
    batches: z.number().int().min(1).max(10_000),
    craftCity: z.enum(CRAFTING_CITIES),
    buyCity: z.enum(CRAFTING_CITIES).optional(),
    sellCity: z.enum(ALL_CITIES).optional(),
    focus: z.boolean().default(false),
    premium: z.boolean().default(false),
    buyStrategy: strategy,
    sellStrategy: strategy,
    stationUsageFee: z.number().finite().min(0).optional(),
    choices: z.record(z.string(), z.enum(['buy', 'craft'])).default({}),
    server: z.enum(SERVERS).optional(),
  })
  .transform(({ buyCity, sellCity, ...b }) => ({
    ...b,
    buyCity: buyCity ?? b.craftCity,
    sellCity: sellCity ?? b.craftCity,
  }));

export type CraftBody = z.output<typeof craftBodySchema>;

const pageField = {
  item: z.string().trim().min(1).max(200),
  batches: z.coerce.number().int().min(1).max(10_000),
  craftCity: z.enum(CRAFTING_CITIES),
  buyCity: z.enum(CRAFTING_CITIES),
  sellCity: z.enum(ALL_CITIES),
  buy: z.enum(['instant', 'order']),
  sell: z.enum(['instant', 'order']),
  fee: z.coerce.number().finite().min(0),
  craft: z.string().max(2000),
} as const;

/** The Forge page query: each invalid parameter falls back to its default, the others are kept. */
export function parseCraftPageQuery(params: URLSearchParams) {
  const pick = <K extends keyof typeof pageField>(key: K): z.output<(typeof pageField)[K]> | undefined => {
    const raw = params.get(key);
    if (raw === null || raw === '') return undefined;
    const r = pageField[key].safeParse(raw);
    return r.success ? (r.data as z.output<(typeof pageField)[K]>) : undefined;
  };
  const craftCity = pick('craftCity') ?? CRAFTING_CITIES[0];
  const craftIds = (pick('craft') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '');
  return {
    item: params.get('item')?.trim() || undefined,
    batches: pick('batches') ?? 1,
    craftCity,
    buyCity: pick('buyCity') ?? craftCity,
    sellCity: pick('sellCity') ?? craftCity,
    focus: params.get('focus') === '1',
    premium: params.get('premium') === '1',
    buy: pick('buy') ?? 'instant',
    sell: pick('sell') ?? 'instant',
    fee: pick('fee'),
    choices: Object.fromEntries(craftIds.map((id) => [id, 'craft' as const])),
    craftIds,
    cities: { crafting: CRAFTING_CITIES as string[], all: ALL_CITIES as string[] },
  };
}
