import { describe, expect, test } from 'bun:test';
import { CONSTANT_KEYS, CraftError, evaluateCraft, round2, type CraftData, type CraftInput } from './craft';

const NOW = '2026-11-21T12:00:00.000Z';
const ago = (h: number) => new Date(Date.parse(NOW) - h * 3_600_000).toISOString();

const DEFAULTS: Record<string, number> = {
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

const row = (patch: Partial<CraftData['prices'][string][string]>) => ({
  sellPriceMin: null,
  sellPriceMinDate: null,
  buyPriceMax: null,
  buyPriceMaxDate: null,
  count24h: 50,
  ...patch,
});

function base(): { input: CraftInput; data: CraftData } {
  const d = ago(1);
  return {
    input: {
      itemId: 'P',
      batches: 1,
      craftCity: 'Martlock',
      buyCity: 'Martlock',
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
        P: { category: 'bags', subcategory: 'bag', itemValue: 0 },
        A: { category: 'resources', subcategory: 'cloth', itemValue: null },
        B: { category: 'resources', subcategory: 'leather', itemValue: null },
      },
      prices: {
        A: { Martlock: row({ sellPriceMin: 100, sellPriceMinDate: d }) },
        B: { Martlock: row({ sellPriceMin: 200, sellPriceMinDate: d }) },
        P: { Martlock: row({ buyPriceMax: 3000, buyPriceMaxDate: d }) },
      },
      constants: Object.fromEntries(
        Object.entries(DEFAULTS).map(([k, value]) => [k, { value, effectiveFrom: '2026-11-01' }]),
      ),
      cityBonuses: [],
      staleAfterHours: 6,
    },
  };
}

test('round2 rounds half away from zero and absorbs float noise', () => {
  expect(round2(1.005)).toBe(1.01);
  expect(round2(-1.005)).toBe(-1.01);
  expect(round2(2035.1999999999998)).toBe(2035.2);
  expect(round2(35.6131)).toBe(35.61);
});

test('hand-computed case', () => {
  const { input, data } = base();
  const r = evaluateCraft(input, data);
  expect(r.perBatch).toEqual({ resourceCost: 2035.2, stationFee: 0, revenue: 2760, profit: 724.8 });
  expect(r.perUnit).toBe(724.8);
  expect(r.marginPct).toBe(35.61);
  expect(r.warnings).toEqual([]);
  expect(r.stale).toBe(false);
  expect(r.constantsVersion).toBe('2026-11-01');
  expect(r.tree.unitCost).toBe(2035.2);
  expect(r.tree.price).toEqual({ value: 3000, city: 'Martlock', date: ago(1) });
});

test('sellCity defaults to craftCity and outputCount scales revenue and per unit', () => {
  const { input, data } = base();
  data.recipes.P.outputCount = 2;
  const r = evaluateCraft(input, data);
  expect(r.perBatch.revenue).toBe(5520);
  expect(r.perUnit).toBe(round2((5520 - 2035.2) / 2));
});

test('constantsVersion is the latest effectiveFrom', () => {
  const { input, data } = base();
  data.constants.rrr_focus.effectiveFrom = '2026-11-15';
  expect(evaluateCraft(input, data).constantsVersion).toBe('2026-11-15');
});

test('return rate uses the subcategory bonus and _TOKEN resources never return', () => {
  const { input, data } = base();
  data.cityBonuses.push('city_bonus:Martlock:bag');
  data.recipes.P.resources[1].itemId = 'T4_TOKEN_X';
  data.prices.T4_TOKEN_X = data.prices.B;
  const r = evaluateCraft(input, data);
  expect(r.tree.children.map((c) => c.returnRate)).toEqual([0.367, 0]);
});

test('item value comes from recipes recursively; a cycle throws recipe_cycle', () => {
  const { input, data } = base();
  data.items.P.itemValue = null;
  data.items.B.itemValue = 8;
  data.recipes.A = { resources: [{ itemId: 'B', count: 2 }], outputCount: 1 };
  const r = evaluateCraft(input, data);
  expect(r.perBatch.stationFee).toBe(round2((8 * 16 + 8 * 8) * 0.1125 * 4));
  expect(r.tree.children[0].craftable).toBe(true);

  data.items.B.itemValue = null;
  data.recipes.B = { resources: [{ itemId: 'A', count: 1 }], outputCount: 1 };
  expect(() => evaluateCraft(input, data)).toThrow(CraftError);
  try {
    evaluateCraft(input, data);
  } catch (e) {
    expect((e as CraftError).code).toBe('recipe_cycle');
  }
});

test('warnings are in tree order without duplicates', () => {
  const { input, data } = base();
  data.recipes.P.resources.push({ itemId: 'A', count: 1 });
  data.prices.P.Martlock.count24h = 2;
  data.prices.A.Martlock.sellPriceMinDate = ago(7);
  delete data.prices.B;
  const r = evaluateCraft(input, data);
  expect(r.warnings).toEqual([
    { code: 'low_volume', itemId: 'P', city: 'Martlock', count: 2 },
    { code: 'stale_price', itemId: 'A', city: 'Martlock', date: ago(7) },
    { code: 'missing_price', itemId: 'B', city: 'Martlock' },
  ]);
  expect(r.stale).toBe(true);
  expect(r.perBatch.resourceCost).toBeNull();
  expect(r.tree.unitCost).toBeNull();
  expect(r.shoppingList.find((s) => s.itemId === 'B')).toEqual({
    itemId: 'B',
    quantity: 7,
    cities: [],
    cheapestCity: null,
  });
});

test('shopping list aggregates a repeated resource and keeps the first city on a tie', () => {
  const { input, data } = base();
  input.batches = 10;
  data.recipes.P.resources.push({ itemId: 'A', count: 2 });
  data.prices.A.Lymhurst = row({ sellPriceMin: 100, sellPriceMinDate: ago(1) });
  const r = evaluateCraft(input, data);
  const a = r.shoppingList.find((s) => s.itemId === 'A')!;
  expect(a.quantity).toBe(Math.ceil(10 * 0.848 * 10));
  expect(a.cheapestCity).toBe('Martlock');
  expect(r.shoppingList.map((s) => s.itemId)).toEqual(['A', 'B']);
});

test('order buying uses buyPriceMax plus the setup fee in the shopping list', () => {
  const { input, data } = base();
  input.buyStrategy = 'order';
  data.prices.A.Martlock.buyPriceMax = 90;
  const r = evaluateCraft(input, data);
  expect(r.shoppingList[0].cities).toEqual([{ city: 'Martlock', unitPrice: 92.25, cost: 92.25 * 7, date: null }]);
  expect(r.tree.children[0].unitCost).toBe(92.25);
});

test('every constant is required and CONSTANT_KEYS has 10 names', () => {
  expect(CONSTANT_KEYS).toHaveLength(10);
  for (const key of CONSTANT_KEYS) {
    const { input, data } = base();
    delete data.constants[key];
    expect(() => evaluateCraft(input, data)).toThrow(expect.objectContaining({ code: 'constants_missing' }));
  }
});

describe('recipe_not_found', () => {
  test('throws for an item without a recipe', () => {
    const { input, data } = base();
    input.itemId = 'A';
    expect(() => evaluateCraft(input, data)).toThrow(expect.objectContaining({ code: 'recipe_not_found' }));
  });
});

describe('crafting chain', () => {
  function chain() {
    const { input, data } = base();
    const d = ago(1);
    data.recipes = {
      P: { resources: [{ itemId: 'I', count: 4 }], outputCount: 1 },
      I: { resources: [{ itemId: 'X', count: 2 }], outputCount: 1 },
    };
    data.items = {
      P: { category: 'bags', subcategory: 'bag', itemValue: 0 },
      I: { category: 'resources', subcategory: 'x', itemValue: 0 },
      X: { category: 'resources', subcategory: 'x', itemValue: null },
    };
    data.prices = {
      X: { Martlock: row({ sellPriceMin: 50, sellPriceMinDate: d }) },
      I: { Martlock: row({ sellPriceMin: 200, sellPriceMinDate: d }) },
      P: { Martlock: row({ buyPriceMax: 3000, buyPriceMaxDate: d }) },
    };
    return { input, data };
  }

  test('no choice: I is bought', () => {
    const { input, data } = chain();
    const r = evaluateCraft(input, data);
    expect(r.perBatch.resourceCost).toBe(678.4);
    expect(r.tree.children[0].mode).toBe('buy');
    expect(r.tree.children[0].craftable).toBe(true);
    expect(r.shoppingList.map((s) => [s.itemId, s.quantity])).toEqual([['I', 4]]);
  });

  test('I crafted from X', () => {
    const { input, data } = chain();
    input.choices = { I: 'craft' };
    const r = evaluateCraft(input, data);
    const i = r.tree.children[0];
    expect(i.mode).toBe('craft');
    expect(i.price).toBeUndefined();
    expect(i.unitCost).toBe(84.8);
    expect(i.children[0].quantity).toBeCloseTo(6.784, 9);
    expect(r.perBatch.resourceCost).toBe(287.64);
    expect(r.shoppingList.map((s) => [s.itemId, s.quantity])).toEqual([['X', 6]]);
    expect(evaluateCraft(input, data)).toEqual(r);
  });

  test('missing price of X makes profit null; missing price of crafted I is fine', () => {
    const { input, data } = chain();
    input.choices = { I: 'craft' };
    delete data.prices.I;
    expect(evaluateCraft(input, data).perBatch.profit).not.toBeNull();
    delete data.prices.X;
    const r = evaluateCraft(input, data);
    expect(r.warnings).toContainEqual({ code: 'missing_price', itemId: 'X', city: 'Martlock' });
    expect(r.perBatch.profit).toBeNull();
  });

  test("I's station fee", () => {
    const { input, data } = chain();
    input.choices = { I: 'craft' };
    data.items.I.itemValue = 100;
    expect(evaluateCraft(input, data).tree.children[0].unitCost).toBeCloseTo(129.8, 6);
  });

  test('craft choice without recipe stays bought', () => {
    const { input, data } = chain();
    input.choices = { X: 'craft' };
    expect(evaluateCraft(input, data)).toEqual(evaluateCraft({ ...input, choices: {} }, data));
  });

  test('cycles', () => {
    const { input, data } = chain();
    data.recipes = {
      P: { resources: [{ itemId: 'I', count: 4 }], outputCount: 1 },
      I: { resources: [{ itemId: 'J', count: 1 }], outputCount: 1 },
      J: { resources: [{ itemId: 'I', count: 1 }], outputCount: 1 },
    };
    input.choices = { I: 'craft', J: 'craft' };
    expect(() => evaluateCraft(input, data)).toThrow(expect.objectContaining({ code: 'recipe_cycle' }));
    input.choices = { I: 'craft' };
    expect(evaluateCraft(input, data).tree.children[0].children[0].mode).toBe('buy');
    data.recipes = { P: { resources: [{ itemId: 'P', count: 1 }], outputCount: 1 } };
    expect(() => evaluateCraft(input, data)).toThrow(expect.objectContaining({ code: 'recipe_cycle' }));
  });

  test('depth 5 is always bought', () => {
    const { input, data } = chain();
    const ids = ['P', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6'];
    data.recipes = {};
    input.choices = {};
    for (let n = 0; n < 6; n++) {
      data.recipes[ids[n]] = { resources: [{ itemId: ids[n + 1], count: 1 }], outputCount: 1 };
      data.prices[ids[n + 1]] = { Martlock: row({ sellPriceMin: 10, sellPriceMinDate: ago(1) }) };
      input.choices[ids[n + 1]] = 'craft';
    }
    let node = evaluateCraft(input, data).tree;
    for (let n = 0; n < 4; n++) node = node.children[0];
    expect(node.itemId).toBe('L4');
    expect(node.mode).toBe('craft');
    const l5 = node.children[0];
    expect(l5.mode).toBe('buy');
    expect(l5.craftable).toBe(false);
    expect(l5.children).toEqual([]);
  });
});
