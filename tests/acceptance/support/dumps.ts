// The pure dump parser (importer/parse.ts), normalizeSearch (src/lib/text.ts) and the committed dump fixture.
// Actions and reads only: the expected values stay in the frozen tests.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './repo.ts';

const PARSE_MODULE = join(ROOT, 'importer/parse.ts');
const TEXT_MODULE = join(ROOT, 'src/lib/text.ts');

export const FIXTURE_ITEMS = 'tests/fixtures/dumps/items.json';
export const FIXTURE_FORMATTED = 'tests/fixtures/dumps/formatted/items.json';

export type Resource = { item_id: string; count: unknown };
export type Recipe = { itemId: string; variant: unknown; resources: Resource[]; [key: string]: unknown };
export type Item = {
  itemId: string;
  tier: unknown;
  enchantment: unknown;
  category: unknown;
  subcategory: unknown;
  names: { en: string; fr: string | null };
  searchNames: { en: string; fr: string };
  [key: string]: unknown;
};
export type ParseResult = { items: Item[]; recipes: Recipe[]; unresolved: string[] };

/** normalizeSearch from src/lib/text.ts. */
export async function normalizeSearch(s: string): Promise<string> {
  const mod: Record<string, any> = await import(TEXT_MODULE);
  if (typeof mod.normalizeSearch !== 'function') throw new Error('src/lib/text.ts does not export normalizeSearch()');
  return mod.normalizeSearch(s);
}

/** Calls parseDumps from importer/parse.ts on the given dump contents. */
export async function parseDumps(itemsJson: unknown, formattedJson: unknown): Promise<ParseResult> {
  const mod: Record<string, any> = await import(PARSE_MODULE);
  if (typeof mod.parseDumps !== 'function') throw new Error('importer/parse.ts does not export parseDumps()');
  return await mod.parseDumps(itemsJson, formattedJson);
}

/** Fresh copies of the two committed fixture files, as parsed JSON. */
export function fixtureDumps(): { items: any; formatted: any } {
  const read = (p: string) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
  return { items: read(FIXTURE_ITEMS), formatted: read(FIXTURE_FORMATTED) };
}

/** The fixture files parsed with parseDumps. */
export async function parsedFixture(): Promise<ParseResult> {
  const { items, formatted } = fixtureDumps();
  return parseDumps(items, formatted);
}

// ---- Reads on a parse result -------------------------------------------------------------------------------------

export const itemIds = (r: ParseResult) => r.items.map((i) => i.itemId);
export const item = (r: ParseResult, id: string) => r.items.find((i) => i.itemId === id);
export const recipesOf = (r: ParseResult, id: string) => r.recipes.filter((x) => x.itemId === id);

// ---- Variations of the fixture -----------------------------------------------------------------------------------

/** Walks every object in a JSON value. */
function walk(value: unknown, visit: (o: Record<string, any>) => void) {
  if (Array.isArray(value)) value.forEach((v) => walk(v, visit));
  else if (value && typeof value === 'object') {
    visit(value as Record<string, any>);
    Object.values(value).forEach((v) => walk(v, visit));
  }
}

/** The formatted fixture with every `FR-FR` value removed from the entry whose UniqueName is `uniqueName`. */
export function formattedWithoutFrench(formatted: any, uniqueName: string): any {
  let found = false;
  walk(formatted, (o) => {
    if (o.UniqueName !== uniqueName) return;
    found = true;
    walk(o, (inner) => delete inner['FR-FR']);
  });
  if (!found) throw new Error(`no formatted entry with UniqueName ${uniqueName} in the fixture`);
  return formatted;
}

/**
 * The items fixture where the first resource of the base (non-enchanted) crafting requirements of item `uniqueName`
 * references `missingId` instead.
 */
export function itemsWithMissingResource(items: any, uniqueName: string, missingId: string): any {
  let replaced = false;
  walk(items, (o) => {
    if (replaced || o['@uniquename'] !== uniqueName || !o.craftingrequirements) return;
    walk(o.craftingrequirements, (req) => {
      if (replaced || !req.craftresource) return;
      const first = Array.isArray(req.craftresource) ? req.craftresource[0] : req.craftresource;
      first['@uniquename'] = missingId;
      delete first['@enchantmentlevel'];
      replaced = true;
    });
  });
  if (!replaced) throw new Error(`no crafting requirement on ${uniqueName} in the fixture`);
  return items;
}
