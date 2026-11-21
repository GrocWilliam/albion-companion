// Pure dump parser: turns ao-bin-dumps `items.json` and `formatted/items.json` into catalog rows.
// No database, no file system, no network: the caller reads the files and writes the rows.
// The dump fields read here are documented in docs/dumps.md.
import { z } from 'zod';
import { normalizeSearch } from '../src/lib/text';

export type ItemRow = {
  itemId: string;
  tier: number | null;
  enchantment: number;
  category: string | null;
  subcategory: string | null;
  names: { en: string; fr: string | null };
  searchNames: { en: string; fr: string };
  stats: Record<string, string>;
};

export type RecipeResource = { item_id: string; count: number };

export type RecipeRow = {
  itemId: string;
  variant: number;
  resources: RecipeResource[];
  outputCount: number;
  craftTime: number;
  station: string | null;
};

export type ParseResult = { items: ItemRow[]; recipes: RecipeRow[]; unresolved: string[] };

// ---- Input schemas -------------------------------------------------------------------------------------------------

/** The XML-to-JSON dump writes a single child as an object and several as an array. */
const oneOrMany = <T extends z.ZodType>(schema: T) =>
  z.union([schema, z.array(schema)]).transform((v): z.output<T>[] => (Array.isArray(v) ? v : [v]));

const intString = (min: number, max = Number.MAX_SAFE_INTEGER) =>
  z.string().regex(/^\d+$/, 'expected an integer').transform(Number).pipe(z.number().int().min(min).max(max));

const numberString = z
  .string()
  .regex(/^\d+(\.\d+)?$/, 'expected a number')
  .transform(Number);

const craftResourceSchema = z.looseObject({
  '@uniquename': z.string().min(1),
  '@count': intString(1),
  '@enchantmentlevel': intString(0, 4).optional(),
});

const craftingRequirementsSchema = z.looseObject({
  '@time': numberString.optional(),
  '@amountcrafted': intString(1).optional(),
  craftresource: oneOrMany(craftResourceSchema).optional(),
});

const enchantmentSchema = z.looseObject({
  '@enchantmentlevel': intString(1, 4),
  craftingrequirements: oneOrMany(craftingRequirementsSchema).optional(),
});

const dumpItemSchema = z.looseObject({
  '@uniquename': z.string().min(1),
  '@tier': intString(1, 8).optional(),
  '@enchantmentlevel': intString(0, 4).optional(),
  '@shopcategory': z.string().optional(),
  '@shopsubcategory1': z.string().optional(),
  '@craftingcategory': z.string().optional(),
  craftingrequirements: oneOrMany(craftingRequirementsSchema).optional(),
  enchantments: z.looseObject({ enchantment: oneOrMany(enchantmentSchema) }).optional(),
});

const itemsDumpSchema = z.looseObject({
  items: z.record(z.string(), z.unknown()),
});

const formattedSchema = z.array(
  z.looseObject({
    UniqueName: z.string().min(1),
    LocalizedNames: z.record(z.string(), z.string().nullable()).nullable().optional(),
  }),
);

type DumpItem = z.output<typeof dumpItemSchema>;
type CraftingRequirements = z.output<typeof craftingRequirementsSchema>;

/** Children of `items` that are not item kinds. */
const NON_ITEM_KEYS = new Set(['shopcategories']);

/** Item attributes turned into dedicated columns, hence left out of `stats`. */
const COLUMN_ATTRIBUTES = new Set(['@uniquename', '@tier', '@enchantmentlevel', '@shopcategory', '@shopsubcategory1']);

// ---- Helpers -------------------------------------------------------------------------------------------------------

/** Item id of a dump name at an enchantment level: `T5_METALBAR_LEVEL2` at 2 is `T5_METALBAR_LEVEL2@2`. */
export function itemIdOf(uniqueName: string, enchantment: number): string {
  return enchantment > 0 ? `${uniqueName}@${enchantment}` : uniqueName;
}

/** Every dump item, validated, in dump order. Throws with the item kind and index on invalid input. */
function dumpItems(itemsJson: unknown): DumpItem[] {
  const root = itemsDumpSchema.parse(itemsJson);
  const out: DumpItem[] = [];
  for (const [kind, value] of Object.entries(root.items)) {
    if (kind.startsWith('@') || NON_ITEM_KEYS.has(kind)) continue;
    const entries = Array.isArray(value) ? value : [value];
    entries.forEach((entry, i) => {
      const parsed = dumpItemSchema.safeParse(entry);
      if (!parsed.success) {
        throw new Error(`invalid dump item items.${kind}[${i}]: ${z.prettifyError(parsed.error)}`);
      }
      out.push(parsed.data);
    });
  }
  return out;
}

/** Raw attributes (string values of `@` keys) without their `@`, minus the ones that are columns. */
function attributes(source: Record<string, unknown>): Record<string, string> {
  const stats: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    if (key.startsWith('@') && !COLUMN_ATTRIBUTES.has(key) && typeof value === 'string') stats[key.slice(1)] = value;
  }
  return stats;
}

function tierOf(item: DumpItem): number | null {
  if (item['@tier'] !== undefined) return item['@tier'];
  const match = /^T([1-8])_/.exec(item['@uniquename']);
  return match ? Number(match[1]) : null;
}

type PendingRecipe = { itemId: string; requirements: CraftingRequirements[]; station: string | null };

// ---- Parser --------------------------------------------------------------------------------------------------------

/**
 * Parses the two dump files into item rows (one per enchantment level), recipe rows (one per crafting requirement
 * variant) and the sorted list of resource ids that match no item. Recipes using an unresolved resource are left out.
 */
export function parseDumps(itemsJson: unknown, formattedJson: unknown): ParseResult {
  const names = new Map<string, Record<string, string | null>>();
  for (const entry of formattedSchema.parse(formattedJson)) {
    if (entry.LocalizedNames && !names.has(entry.UniqueName)) names.set(entry.UniqueName, entry.LocalizedNames);
  }

  const items: ItemRow[] = [];
  const pending: PendingRecipe[] = [];
  const seen = new Set<string>();

  const addItem = (
    itemId: string,
    baseName: string,
    enchantment: number,
    base: DumpItem,
    stats: Record<string, string>,
    requirements: CraftingRequirements[] | undefined,
  ) => {
    if (seen.has(itemId)) return;
    seen.add(itemId);
    const localized = names.get(itemId) ?? names.get(baseName);
    const en = localized?.['EN-US'] || baseName;
    const fr = localized?.['FR-FR'] || null;
    items.push({
      itemId,
      tier: tierOf(base),
      enchantment,
      category: base['@shopcategory'] ?? null,
      subcategory: base['@shopsubcategory1'] ?? null,
      names: { en, fr },
      searchNames: { en: normalizeSearch(en), fr: normalizeSearch(fr ?? en) },
      stats,
    });
    if (requirements) pending.push({ itemId, requirements, station: base['@craftingcategory'] ?? null });
  };

  for (const item of dumpItems(itemsJson)) {
    const name = item['@uniquename'];
    // Enchanted resources are their own dump entries (`T5_METALBAR_LEVEL2`, `@enchantmentlevel` 2).
    const level = item['@enchantmentlevel'] ?? 0;
    const baseStats = attributes(item);
    addItem(itemIdOf(name, level), name, level, item, baseStats, item.craftingrequirements);
    // Enchanted equipment is an `enchantments.enchantment` element of its base item.
    for (const enchantment of item.enchantments?.enchantment ?? []) {
      const n = enchantment['@enchantmentlevel'];
      const stats = { ...baseStats, ...attributes(enchantment) };
      addItem(itemIdOf(name, n), name, n, item, stats, enchantment.craftingrequirements);
    }
  }

  const unresolved = new Set<string>();
  const recipes: RecipeRow[] = [];
  for (const { itemId, requirements, station } of pending) {
    requirements.forEach((req, variant) => {
      const resources = (req.craftresource ?? []).map((r) => ({
        item_id: itemIdOf(r['@uniquename'], r['@enchantmentlevel'] ?? 0),
        count: r['@count'],
      }));
      const missing = resources.filter((r) => !seen.has(r.item_id));
      missing.forEach((r) => unresolved.add(r.item_id));
      if (resources.length === 0 || missing.length > 0) return;
      recipes.push({
        itemId,
        variant,
        resources,
        outputCount: req['@amountcrafted'] ?? 1,
        craftTime: req['@time'] ?? 0,
        station,
      });
    });
  }

  return { items, recipes, unresolved: [...unresolved].sort() };
}
