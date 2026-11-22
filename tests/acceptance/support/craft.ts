// Pure craft calculator (src/lib/calc/craft.ts): scenarios built from the story's hand-computed case, the call to
// evaluateCraft and reads of its result and source. Actions and reads only: the expected values stay in the frozen tests.
// The module is loaded through a computed path so svelte-check does not tie these helpers to its exact types.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './repo.ts';

export const CRAFT_MODULE = 'src/lib/calc/craft.ts';

/** "now" of every scenario. */
export const NOW = '2026-11-21T12:00:00.000Z';

/** ISO date `hours` before NOW. */
export function hoursBeforeNow(hours: number): string {
  return new Date(Date.parse(NOW) - hours * 3_600_000).toISOString();
}

/** Category and subcategory of the crafted item P. */
export const P_CATEGORY = 'bags';
export const P_SUBCATEGORY = 'bag';

export type PriceRow = {
  sellPriceMin: number | null;
  sellPriceMinDate: string | null;
  buyPriceMax: number | null;
  buyPriceMaxDate: string | null;
  count24h: number | null;
};

export type Scenario = {
  input: {
    itemId: string;
    batches: number;
    craftCity: string;
    buyCity: string;
    sellCity?: string;
    focus: boolean;
    premium: boolean;
    buyStrategy: 'instant' | 'order';
    sellStrategy: 'instant' | 'order';
    stationUsageFee?: number;
    choices?: Record<string, 'buy' | 'craft'>;
    now: string;
  };
  data: {
    recipes: Record<string, { resources: { itemId: string; count: number }[]; outputCount: number }>;
    items: Record<string, { category: string; subcategory: string; itemValue: number | null }>;
    prices: Record<string, Record<string, PriceRow>>;
    constants: Record<string, { value: number; effectiveFrom: string }>;
    cityBonuses: string[];
    staleAfterHours: number;
  };
};

const DEFAULT_CONSTANTS: Record<string, number> = {
  market_tax_premium: 0.04,
  market_tax_standard: 0.08,
  order_setup_fee: 0.025,
  rrr_base: 0.152,
  rrr_city_bonus: 0.367,
  rrr_focus: 0.435,
  rrr_focus_city_bonus: 0.539,
  station_fee_factor: 0.1125,
  station_usage_fee_default: 400,
  low_volume_threshold: 10,
};

function emptyRow(): PriceRow {
  return { sellPriceMin: null, sellPriceMinDate: null, buyPriceMax: null, buyPriceMaxDate: null, count24h: 50 };
}

/**
 * The story's hand-computed case: P = A × 8 + B × 8 (outputCount 1), P itemValue 0 and no city bonus, constants at
 * their defaults effective 2026-11-01; in Martlock A sells at 100, B at 200, P is bought at 3,000, all 1 h old,
 * count24h 50; craft/buy/sell in Martlock, no focus, no premium, instant both ways, 1 batch; staleAfterHours 6.
 */
export function handComputedCase(): Scenario {
  const date = hoursBeforeNow(1);
  return {
    input: {
      itemId: 'P',
      batches: 1,
      craftCity: 'Martlock',
      buyCity: 'Martlock',
      sellCity: 'Martlock',
      focus: false,
      premium: false,
      buyStrategy: 'instant',
      sellStrategy: 'instant',
      now: NOW,
    },
    data: {
      recipes: {
        P: {
          resources: [
            { itemId: 'A', count: 8 },
            { itemId: 'B', count: 8 },
          ],
          outputCount: 1,
        },
      },
      items: {
        P: { category: P_CATEGORY, subcategory: P_SUBCATEGORY, itemValue: 0 },
        A: { category: 'resources', subcategory: 'cloth', itemValue: null },
        B: { category: 'resources', subcategory: 'leather', itemValue: null },
      },
      prices: {
        A: { Martlock: { ...emptyRow(), sellPriceMin: 100, sellPriceMinDate: date } },
        B: { Martlock: { ...emptyRow(), sellPriceMin: 200, sellPriceMinDate: date } },
        P: { Martlock: { ...emptyRow(), buyPriceMax: 3000, buyPriceMaxDate: date } },
      },
      constants: Object.fromEntries(
        Object.entries(DEFAULT_CONSTANTS).map(([k, value]) => [k, { value, effectiveFrom: '2026-11-01' }]),
      ),
      cityBonuses: [],
      staleAfterHours: 6,
    },
  };
}

/** Sets fields of `itemId`'s price row in `city` (a new city row is added last in key order, empty, count24h 50). */
export function setPrice(s: Scenario, itemId: string, city: string, patch: Partial<PriceRow>): void {
  const cities = (s.data.prices[itemId] ??= {});
  cities[city] = { ...(cities[city] ?? emptyRow()), ...patch };
}

/** Removes `itemId`'s price row in `city`. */
export function removePrice(s: Scenario, itemId: string, city: string): void {
  if (s.data.prices[itemId]) delete s.data.prices[itemId][city];
}

/** Sets the item value of `itemId`. */
export function setItemValue(s: Scenario, itemId: string, itemValue: number | null): void {
  s.data.items[itemId].itemValue = itemValue;
}

/** Adds the key `city_bonus:<city>:<categoryOrSubcategory>` to the city bonuses. */
export function addCityBonus(s: Scenario, city: string, categoryOrSubcategory: string): void {
  s.data.cityBonuses.push(`city_bonus:${city}:${categoryOrSubcategory}`);
}

/** Removes a game constant. */
export function removeConstant(s: Scenario, key: string): void {
  delete s.data.constants[key];
}

/** Renames a resource everywhere it appears (recipe, items, prices). */
export function renameResource(s: Scenario, from: string, to: string): void {
  for (const recipe of Object.values(s.data.recipes)) {
    for (const r of recipe.resources) if (r.itemId === from) r.itemId = to;
  }
  if (s.data.items[from]) {
    s.data.items[to] = s.data.items[from];
    delete s.data.items[from];
  }
  if (s.data.prices[from]) {
    s.data.prices[to] = s.data.prices[from];
    delete s.data.prices[from];
  }
}

/** The calc module. */
export async function craftModule(): Promise<any> {
  const path = join(ROOT, CRAFT_MODULE);
  return await import(path);
}

/** evaluateCraft(input, data) of the scenario (on deep copies, so a scenario can be evaluated again unchanged). */
export async function evaluate(s: Scenario): Promise<any> {
  const { evaluateCraft } = await craftModule();
  return evaluateCraft(structuredClone(s.input), structuredClone(s.data));
}

/** The error evaluateCraft throws on the scenario (null when it returns), and whether it is a CraftError. */
export async function evaluationError(s: Scenario): Promise<{ isCraftError: boolean; code: unknown } | null> {
  const { evaluateCraft, CraftError } = await craftModule();
  try {
    evaluateCraft(structuredClone(s.input), structuredClone(s.data));
    return null;
  } catch (e) {
    return { isCraftError: typeof CraftError === 'function' && e instanceof CraftError, code: (e as any)?.code };
  }
}

/** The exported CONSTANT_KEYS list. */
export async function constantKeys(): Promise<unknown> {
  return (await craftModule()).CONSTANT_KEYS;
}

/** Warnings of a result with a given code. */
export function warningsOf(result: any, code: string): any[] {
  return (result.warnings as any[]).filter((w) => w.code === code);
}

/** The tree node of a recipe resource (a direct child of the root). */
export function treeChild(result: any, itemId: string): any {
  return (result.tree.children as any[]).find((c) => c.itemId === itemId);
}

/** Item ids of the root's children, in order. */
export function treeChildIds(result: any): string[] {
  return (result.tree.children as any[]).map((c) => c.itemId);
}

/** The shopping list row of `itemId`. */
export function shoppingRow(result: any, itemId: string): any {
  return (result.shoppingList as any[]).find((r) => r.itemId === itemId);
}

/** Every leaf value of a result (strings, numbers, booleans, null), at any depth. */
export function leafValues(value: unknown): unknown[] {
  if (value === null || typeof value !== 'object') return [value];
  return Object.values(value as object).flatMap(leafValues);
}

/** Every key name of a result, at any depth. */
export function keyNames(value: unknown): string[] {
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value as object).flatMap(([k, v]) => [k, ...keyNames(v)]);
}

/** Source of the calc module with comments removed. */
export function craftSourceCode(): string {
  const text = readFileSync(join(ROOT, CRAFT_MODULE), 'utf8');
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
}

/** Module specifiers the calc module imports (static, side-effect, re-export and dynamic imports). */
export function craftImports(): string[] {
  const src = craftSourceCode();
  const specs: string[] = [];
  for (const re of [
    /\bfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"`]([^'"`]+)['"`]\s*\)/g,
    /\brequire\s*\(\s*['"`]([^'"`]+)['"`]\s*\)/g,
  ]) {
    for (const m of src.matchAll(re)) specs.push(m[1]);
  }
  return specs;
}

// ---- #84: crafting chain scenarios ----

/** Scenario with `choices` set. */
export function withChoices(s: Scenario, choices: Record<string, 'buy' | 'craft'>): Scenario {
  s.input.choices = choices;
  return s;
}

/** Plain resource entry of `items`. */
function resourceItem(itemValue: number | null = 0) {
  return { category: 'resources', subcategory: 'cloth', itemValue };
}

/**
 * The story's "chain case": P = I × 4, I = X × 2 (both outputCount 1, itemValue 0); in Martlock X sells at 50,
 * I at 200, P is bought at 3,000, all fresh; default constants, no bonus, no focus, instant, 1 batch, all Martlock.
 */
export function chainCase(): Scenario {
  const s = handComputedCase();
  const date = hoursBeforeNow(1);
  s.data.recipes = {
    P: { resources: [{ itemId: 'I', count: 4 }], outputCount: 1 },
    I: { resources: [{ itemId: 'X', count: 2 }], outputCount: 1 },
  };
  s.data.items = {
    P: { category: P_CATEGORY, subcategory: P_SUBCATEGORY, itemValue: 0 },
    I: resourceItem(0),
    X: resourceItem(null),
  };
  s.data.prices = {};
  setPrice(s, 'X', 'Martlock', { sellPriceMin: 50, sellPriceMinDate: date });
  setPrice(s, 'I', 'Martlock', { sellPriceMin: 200, sellPriceMinDate: date });
  setPrice(s, 'P', 'Martlock', { buyPriceMax: 3000, buyPriceMaxDate: date });
  return s;
}

/** Recipes P = I × 4, I = J × 1, J = I × 1 (prices for I and J). */
export function cycleCase(): Scenario {
  const s = chainCase();
  const date = hoursBeforeNow(1);
  s.data.recipes = {
    P: { resources: [{ itemId: 'I', count: 4 }], outputCount: 1 },
    I: { resources: [{ itemId: 'J', count: 1 }], outputCount: 1 },
    J: { resources: [{ itemId: 'I', count: 1 }], outputCount: 1 },
  };
  s.data.items.J = resourceItem(0);
  setPrice(s, 'J', 'Martlock', { sellPriceMin: 100, sellPriceMinDate: date });
  return s;
}

/** Recipe P = P × 1. */
export function selfCycleCase(): Scenario {
  const s = chainCase();
  s.data.recipes = { P: { resources: [{ itemId: 'P', count: 1 }], outputCount: 1 } };
  return s;
}

/** Linear chain P → L1 → … → L6 (count 1 each), every Lk priced at 10 in Martlock and marked craft. */
export function linearChainCase(): Scenario {
  const s = chainCase();
  const date = hoursBeforeNow(1);
  s.data.recipes = {};
  s.data.items = { P: { category: P_CATEGORY, subcategory: P_SUBCATEGORY, itemValue: 0 } };
  s.data.prices = {};
  setPrice(s, 'P', 'Martlock', { buyPriceMax: 3000, buyPriceMaxDate: date });
  const choices: Record<string, 'craft'> = {};
  let parent = 'P';
  for (let k = 1; k <= 6; k++) {
    const id = `L${k}`;
    s.data.recipes[parent] = { resources: [{ itemId: id, count: 1 }], outputCount: 1 };
    s.data.items[id] = resourceItem(0);
    setPrice(s, id, 'Martlock', { sellPriceMin: 10, sellPriceMinDate: date });
    choices[id] = 'craft';
    parent = id;
  }
  s.data.recipes.L5 = { resources: [{ itemId: 'L6', count: 1 }], outputCount: 1 };
  s.input.choices = choices;
  return s;
}

/** Node of `itemId` anywhere in the tree (depth-first), or undefined. */
export function findNode(node: any, itemId: string): any {
  if (node.itemId === itemId) return node;
  for (const c of node.children as any[]) {
    const f = findNode(c, itemId);
    if (f) return f;
  }
  return undefined;
}

/** Every node of the tree, pre-order. */
export function allNodes(node: any): any[] {
  return [node, ...(node.children as any[]).flatMap(allNodes)];
}
