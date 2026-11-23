// Pure craft calculator: profit, fees, return rates, shopping list and warnings of a single-level recipe.
// No db, no network, no clock ("now" is `input.now`), no numeric game constant: every rate comes from `data.constants`.
import { isStale } from '../age';

export const CONSTANT_KEYS = [
  'market_tax_premium',
  'market_tax_standard',
  'order_setup_fee',
  'rrr_base',
  'rrr_city_bonus',
  'rrr_focus',
  'rrr_focus_city_bonus',
  'station_fee_factor',
  'station_usage_fee_default',
  'low_volume_threshold',
] as const;

export type ConstantKey = (typeof CONSTANT_KEYS)[number];
const MAX_DEPTH = 5;

export type Strategy = 'instant' | 'order';

export type CraftInput = {
  itemId: string;
  batches: number;
  craftCity: string;
  buyCity: string;
  sellCity?: string;
  focus: boolean;
  premium: boolean;
  buyStrategy: Strategy;
  sellStrategy: Strategy;
  stationUsageFee?: number;
  /** Resources marked 'craft' are costed from their own recipe (depth < 5); the others are bought. */
  choices?: Record<string, 'buy' | 'craft'>;
  now: string;
};

export type CityPrice = {
  sellPriceMin: number | null;
  sellPriceMinDate: string | null;
  buyPriceMax: number | null;
  buyPriceMaxDate: string | null;
  count24h: number | null;
};

export type CraftData = {
  recipes: Record<string, { resources: { itemId: string; count: number }[]; outputCount: number }>;
  items: Record<string, { category: string; subcategory: string; itemValue: number | null }>;
  /** Item id → city → price; city keys in display order. */
  prices: Record<string, Record<string, CityPrice>>;
  constants: Record<string, { value: number; effectiveFrom: string }>;
  cityBonuses: string[];
  staleAfterHours: number;
};

export type Money = {
  resourceCost: number | null;
  stationFee: number;
  revenue: number | null;
  profit: number | null;
};

export type PriceRead = { value: number | null; city: string; date: string | null };

export type CraftNode = {
  itemId: string;
  quantity: number;
  returnRate: number;
  mode: 'buy' | 'craft';
  craftable: boolean;
  unitCost: number | null;
  price?: PriceRead;
  children: CraftNode[];
};

export type ShoppingRow = {
  itemId: string;
  quantity: number;
  cities: { city: string; unitPrice: number; cost: number; date: string | null }[];
  cheapestCity: string | null;
};

export type CraftWarning = {
  code: 'stale_price' | 'low_volume' | 'missing_price' | 'station_fee_unknown';
  itemId: string;
  city?: string;
  date?: string;
  count?: number;
};

export type CraftResult = {
  itemId: string;
  batches: number;
  outputCount: number;
  perBatch: Money;
  total: Money;
  perUnit: number | null;
  marginPct: number | null;
  tree: CraftNode;
  shoppingList: ShoppingRow[];
  warnings: CraftWarning[];
  stale: boolean;
  constantsVersion: string;
};

export type CraftErrorCode = 'recipe_not_found' | 'recipe_cycle' | 'constants_missing';

export class CraftError extends Error {
  readonly code: CraftErrorCode;
  constructor(code: CraftErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'CraftError';
    this.code = code;
  }
}

/** Rounds to 2 decimals, half away from zero (toPrecision absorbs float noise such as 2035.1999999). */
export function round2(x: number): number {
  const scaled = Number((Math.abs(x) * 100).toPrecision(15));
  const r = Math.round(scaled) / 100;
  return x < 0 ? -r : r;
}

const roundOrNull = (x: number | null): number | null => (x === null ? null : round2(x));

function readConstants(data: Pick<CraftData, 'constants'>): Record<ConstantKey, number> {
  const out = {} as Record<ConstantKey, number>;
  for (const key of CONSTANT_KEYS) {
    const c = data.constants[key];
    if (!c || typeof c.value !== 'number' || !Number.isFinite(c.value)) {
      throw new CraftError('constants_missing', `game constant ${key} is missing`);
    }
    out[key] = c.value;
  }
  return out;
}

/** The newest `effectiveFrom` of the required constants; throws `constants_missing` when one is missing. */
export function constantsVersionOf(data: Pick<CraftData, 'constants'>): string {
  readConstants(data);
  let version = '';
  for (const key of CONSTANT_KEYS) {
    const from = data.constants[key].effectiveFrom;
    if (from > version) version = from;
  }
  return version;
}

/** True for resources that never return (artefacts, tokens). */
function neverReturns(itemId: string): boolean {
  return itemId.includes('_ARTEFACT_') || itemId.includes('_TOKEN');
}

/** Item value: the item's own, else Σ count × item value of its recipe resources, recursively; null when unknown. */
function itemValueOf(id: string, data: CraftData, seen: Set<string> = new Set()): number | null {
  const own = data.items[id]?.itemValue;
  if (own !== null && own !== undefined) return own;
  const recipe = data.recipes[id];
  if (!recipe) return null;
  if (seen.has(id)) throw new CraftError('recipe_cycle', `recipe cycle through ${id}`);
  seen.add(id);
  let sum = 0;
  for (const r of recipe.resources) {
    const v = itemValueOf(r.itemId, data, seen);
    if (v === null) {
      seen.delete(id);
      return null;
    }
    sum += r.count * v;
  }
  seen.delete(id);
  return sum;
}

type Read = { raw: number | null; unit: number | null; date: string | null; count: number | null };

/** Price paid for one unit bought with `strategy` (order adds the setup fee). */
function buyRead(row: CityPrice | undefined, strategy: Strategy, k: Record<ConstantKey, number>): Read {
  const count = row?.count24h ?? null;
  if (strategy === 'instant') {
    const raw = row?.sellPriceMin ?? null;
    return { raw, unit: raw, date: row?.sellPriceMinDate ?? null, count };
  }
  const raw = row?.buyPriceMax ?? null;
  return { raw, unit: raw === null ? null : raw * (1 + k.order_setup_fee), date: row?.buyPriceMaxDate ?? null, count };
}

/** Amount received for one unit sold with `strategy`, after tax (and setup fee for an order). */
function sellRead(row: CityPrice | undefined, strategy: Strategy, tax: number, k: Record<ConstantKey, number>): Read {
  const count = row?.count24h ?? null;
  if (strategy === 'instant') {
    const raw = row?.buyPriceMax ?? null;
    return { raw, unit: raw === null ? null : raw * (1 - tax), date: row?.buyPriceMaxDate ?? null, count };
  }
  const raw = row?.sellPriceMin ?? null;
  return {
    raw,
    unit: raw === null ? null : raw * (1 - tax - k.order_setup_fee),
    date: row?.sellPriceMinDate ?? null,
    count,
  };
}

export function evaluateCraft(input: CraftInput, data: CraftData): CraftResult {
  const k = readConstants(data);
  const recipe = data.recipes[input.itemId];
  if (!recipe) throw new CraftError('recipe_not_found', `no recipe for ${input.itemId}`);

  const now = new Date(input.now);
  const sellCity = input.sellCity ?? input.craftCity;
  const tax = input.premium ? k.market_tax_premium : k.market_tax_standard;
  const usageFee = input.stationUsageFee ?? k.station_usage_fee_default;
  const outputCount = recipe.outputCount;
  const batches = input.batches;

  const warnings: CraftWarning[] = [];
  const seenWarnings = new Set<string>();
  const warn = (w: CraftWarning) => {
    const key = JSON.stringify([w.code, w.itemId, w.city ?? null, w.date ?? null, w.count ?? null]);
    if (seenWarnings.has(key)) return;
    seenWarnings.add(key);
    warnings.push(w);
  };
  const checkRead = (itemId: string, city: string, read: Read) => {
    if (read.raw === null) {
      warn({ code: 'missing_price', itemId, city });
      return;
    }
    if (isStale(read.date, data.staleAfterHours, now)) {
      warn(
        read.date === null
          ? { code: 'stale_price', itemId, city }
          : { code: 'stale_price', itemId, city, date: read.date },
      );
    }
    if (read.count !== null && read.count < k.low_volume_threshold) {
      warn({ code: 'low_volume', itemId, city, count: read.count });
    }
  };

  const rateFor = (id: string, city: string): number => {
    const meta = data.items[id];
    const prefix = `city_bonus:${city}:`;
    const bonus =
      meta !== undefined &&
      (data.cityBonuses.includes(prefix + meta.category) || data.cityBonuses.includes(prefix + meta.subcategory));
    return input.focus ? (bonus ? k.rrr_focus_city_bonus : k.rrr_focus) : bonus ? k.rrr_city_bonus : k.rrr_base;
  };
  const choices = input.choices ?? {};
  const feeOf = (id: string, count: number): number => {
    const v = itemValueOf(id, data);
    if (v === null) {
      warn({ code: 'station_fee_unknown', itemId: id });
      return 0;
    }
    return ((v * k.station_fee_factor * usageFee) / 100) * count;
  };

  // Root: sell price, then station fee.
  const sell = sellRead(data.prices[input.itemId]?.[sellCity], input.sellStrategy, tax, k);
  checkRead(input.itemId, sellCity, sell);
  const revenue = sell.unit === null ? null : sell.unit * outputCount;
  const stationFee = feeOf(input.itemId, outputCount);

  const needed = new Map<string, number>();
  // Expands the resources of a crafted node (depth d); returns its children and the raw cost of its resources.
  const expand = (
    id: string,
    rec: CraftData['recipes'][string],
    netQty: number,
    depth: number,
    ancestors: string[],
  ): { children: CraftNode[]; cost: number | null } => {
    const rate = rateFor(id, input.craftCity);
    const chain = [...ancestors, id];
    let cost: number | null = 0;
    const children: CraftNode[] = [];
    for (const res of rec.resources) {
      const r = neverReturns(res.itemId) ? 0 : rate;
      const childDepth = depth + 1;
      const childRec = data.recipes[res.itemId];
      const crafted = choices[res.itemId] === 'craft' && childRec !== undefined && childDepth < MAX_DEPTH;
      if (chain.includes(res.itemId) && (crafted || res.itemId === input.itemId)) {
        throw new CraftError('recipe_cycle', `recipe cycle through ${res.itemId}`);
      }
      const quantity = netQty * res.count;
      const craftable = childRec !== undefined && childDepth < MAX_DEPTH;
      let unit: number | null;
      let node: CraftNode;
      if (crafted) {
        const net = (quantity * (1 - r)) / childRec.outputCount;
        const fee = feeOf(res.itemId, childRec.outputCount);
        const sub = expand(res.itemId, childRec, net, childDepth, chain);
        unit = sub.cost === null ? null : (sub.cost + fee) / childRec.outputCount;
        node = {
          itemId: res.itemId,
          quantity,
          returnRate: r,
          mode: 'craft',
          craftable,
          unitCost: roundOrNull(unit),
          children: sub.children,
        };
      } else {
        const read = buyRead(data.prices[res.itemId]?.[input.buyCity], input.buyStrategy, k);
        checkRead(res.itemId, input.buyCity, read);
        unit = read.unit;
        needed.set(res.itemId, (needed.get(res.itemId) ?? 0) + quantity * (1 - r) * batches);
        node = {
          itemId: res.itemId,
          quantity,
          returnRate: r,
          mode: 'buy',
          craftable,
          unitCost: roundOrNull(read.unit),
          price: { value: read.raw, city: input.buyCity, date: read.date },
          children: [],
        };
      }
      cost = cost === null || unit === null ? null : cost + res.count * unit * (1 - r);
      children.push(node);
    }
    return { children, cost };
  };
  const { children, cost: resourceCost } = expand(input.itemId, recipe, 1, 0, []);

  const profit = resourceCost === null || revenue === null ? null : revenue - resourceCost - stationFee;
  const spent = resourceCost === null ? null : resourceCost + stationFee;
  const perUnit = profit === null ? null : profit / outputCount;
  const marginPct = profit === null || spent === null || spent === 0 ? null : (profit / spent) * 100;

  const shoppingList: ShoppingRow[] = [];
  for (const [itemId, gross] of needed) {
    const quantity = Math.ceil(Number(gross.toPrecision(12)));
    const cities: ShoppingRow['cities'] = [];
    for (const [city, row] of Object.entries(data.prices[itemId] ?? {})) {
      const read = buyRead(row, input.buyStrategy, k);
      if (read.unit === null) continue;
      cities.push({ city, unitPrice: round2(read.unit), cost: round2(read.unit * quantity), date: read.date });
    }
    let cheapestCity: string | null = null;
    let cheapest = Infinity;
    for (const c of cities) {
      if (c.unitPrice < cheapest) {
        cheapest = c.unitPrice;
        cheapestCity = c.city;
      }
    }
    shoppingList.push({ itemId, quantity, cities, cheapestCity });
  }

  const tree: CraftNode = {
    itemId: input.itemId,
    quantity: outputCount,
    returnRate: 0,
    mode: 'craft',
    craftable: true,
    unitCost: spent === null ? null : round2(spent / outputCount),
    price: { value: sell.raw, city: sellCity, date: sell.date },
    children,
  };

  const times = (x: number | null) => (x === null ? null : round2(x * batches));
  const constantsVersion = constantsVersionOf(data);

  return {
    itemId: input.itemId,
    batches,
    outputCount,
    perBatch: {
      resourceCost: roundOrNull(resourceCost),
      stationFee: round2(stationFee),
      revenue: roundOrNull(revenue),
      profit: roundOrNull(profit),
    },
    total: {
      resourceCost: times(resourceCost),
      stationFee: round2(stationFee * batches),
      revenue: times(revenue),
      profit: times(profit),
    },
    perUnit: roundOrNull(perUnit),
    marginPct: roundOrNull(marginPct),
    tree,
    shoppingList,
    warnings,
    stale: warnings.some((w) => w.code === 'stale_price'),
    constantsVersion,
  };
}
