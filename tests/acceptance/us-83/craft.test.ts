// #83: pure craft calculator, evaluateCraft of src/lib/calc/craft.ts, called directly (no server, no network).
// Every scenario starts from the story's hand-computed case (support/craft.ts handComputedCase).
import { describe, expect, test } from 'bun:test';
import {
  addCityBonus,
  constantKeys,
  craftImports,
  craftSourceCode,
  evaluate,
  evaluationError,
  handComputedCase,
  hoursBeforeNow,
  keyNames,
  leafValues,
  P_CATEGORY,
  P_SUBCATEGORY,
  removeConstant,
  removePrice,
  renameResource,
  setItemValue,
  setPrice,
  shoppingRow,
  treeChild,
  treeChildIds,
  warningsOf,
} from '../support/craft.ts';

describe('given the hand-computed case', () => {
  test('when evaluateCraft runs, then resourceCost 2035.2, stationFee 0, revenue 2760, profit 724.8', async () => {
    const r = await evaluate(handComputedCase());
    expect(r.perBatch.resourceCost).toBe(2035.2);
    expect(r.perBatch.stationFee).toBe(0);
    expect(r.perBatch.revenue).toBe(2760);
    expect(r.perBatch.profit).toBe(724.8);
  });

  test('when evaluateCraft runs, then perUnit is 724.8 and marginPct 35.61', async () => {
    const r = await evaluate(handComputedCase());
    expect(r.perUnit).toBe(724.8);
    expect(r.marginPct).toBe(35.61);
  });

  test('when evaluateCraft runs, then warnings is empty, stale is false and constantsVersion is 2026-11-01', async () => {
    const r = await evaluate(handComputedCase());
    expect(r.warnings).toEqual([]);
    expect(r.stale).toBe(false);
    expect(r.constantsVersion).toBe('2026-11-01');
  });

  test('when evaluateCraft runs, then the result echoes itemId, batches and outputCount', async () => {
    const r = await evaluate(handComputedCase());
    expect(r.itemId).toBe('P');
    expect(r.batches).toBe(1);
    expect(r.outputCount).toBe(1);
  });
});

test('given the hand-computed case with batches 10, then total.resourceCost 20352, total.revenue 27600, total.profit 7248', async () => {
  const s = handComputedCase();
  s.input.batches = 10;
  const r = await evaluate(s);
  expect(r.total.resourceCost).toBe(20352);
  expect(r.total.revenue).toBe(27600);
  expect(r.total.profit).toBe(7248);
  expect(r.perBatch.resourceCost).toBe(2035.2);
});

describe('return rates', () => {
  test('given the hand-computed case with focus true, then resourceCost is 1356', async () => {
    const s = handComputedCase();
    s.input.focus = true;
    expect((await evaluate(s)).perBatch.resourceCost).toBe(1356);
  });

  test("given a city bonus city_bonus:Martlock:<P's category> and focus false, then resourceCost is 1519.2", async () => {
    const s = handComputedCase();
    addCityBonus(s, 'Martlock', P_CATEGORY);
    expect((await evaluate(s)).perBatch.resourceCost).toBe(1519.2);
  });

  test("given a city bonus city_bonus:Martlock:<P's subcategory> and focus false, then resourceCost is 1519.2", async () => {
    const s = handComputedCase();
    addCityBonus(s, 'Martlock', P_SUBCATEGORY);
    expect((await evaluate(s)).perBatch.resourceCost).toBe(1519.2);
  });

  test('given the Martlock city bonus and focus true, then resourceCost is 1106.4', async () => {
    const s = handComputedCase();
    addCityBonus(s, 'Martlock', P_CATEGORY);
    s.input.focus = true;
    expect((await evaluate(s)).perBatch.resourceCost).toBe(1106.4);
  });

  test("given a city bonus key for another city only (city_bonus:Lymhurst:<P's category>), then resourceCost is 2035.2", async () => {
    const s = handComputedCase();
    addCityBonus(s, 'Lymhurst', P_CATEGORY);
    expect((await evaluate(s)).perBatch.resourceCost).toBe(2035.2);
  });

  test('given resource B renamed T4_ARTEFACT_X (same price 200), then its node has returnRate 0 and resourceCost is 2278.4', async () => {
    const s = handComputedCase();
    renameResource(s, 'B', 'T4_ARTEFACT_X');
    const r = await evaluate(s);
    expect(treeChild(r, 'T4_ARTEFACT_X').returnRate).toBe(0);
    expect(r.perBatch.resourceCost).toBe(2278.4);
  });
});

describe('tax and strategies', () => {
  test('given the hand-computed case with premium true, then revenue is 2880 and profit 844.8', async () => {
    const s = handComputedCase();
    s.input.premium = true;
    const r = await evaluate(s);
    expect(r.perBatch.revenue).toBe(2880);
    expect(r.perBatch.profit).toBe(844.8);
  });

  test('given sellStrategy order and P sellPriceMin 3,200, then revenue is 2864', async () => {
    const s = handComputedCase();
    s.input.sellStrategy = 'order';
    setPrice(s, 'P', 'Martlock', { sellPriceMin: 3200, sellPriceMinDate: hoursBeforeNow(1) });
    expect((await evaluate(s)).perBatch.revenue).toBe(2864);
  });

  test('given buyStrategy order and A buyPriceMax 90, B buyPriceMax 180, then resourceCost is 1877.47', async () => {
    const s = handComputedCase();
    s.input.buyStrategy = 'order';
    setPrice(s, 'A', 'Martlock', { buyPriceMax: 90, buyPriceMaxDate: hoursBeforeNow(1) });
    setPrice(s, 'B', 'Martlock', { buyPriceMax: 180, buyPriceMaxDate: hoursBeforeNow(1) });
    expect((await evaluate(s)).perBatch.resourceCost).toBe(1877.47);
  });
});

describe('station fee and item value', () => {
  test('given P itemValue null, A itemValue 4 and B itemValue 8 (no recipes), then stationFee is 43.2 and profit 681.6', async () => {
    const s = handComputedCase();
    setItemValue(s, 'P', null);
    setItemValue(s, 'A', 4);
    setItemValue(s, 'B', 8);
    const r = await evaluate(s);
    expect(r.perBatch.stationFee).toBe(43.2);
    expect(r.perBatch.profit).toBe(681.6);
  });

  test('given P itemValue null, A 4, B 8 and stationUsageFee 800, then stationFee is 86.4', async () => {
    const s = handComputedCase();
    setItemValue(s, 'P', null);
    setItemValue(s, 'A', 4);
    setItemValue(s, 'B', 8);
    s.input.stationUsageFee = 800;
    expect((await evaluate(s)).perBatch.stationFee).toBe(86.4);
  });

  test('given P, A and B all with itemValue null and no recipes for A and B, then stationFee is 0 and a station_fee_unknown warning names P', async () => {
    const s = handComputedCase();
    setItemValue(s, 'P', null);
    const r = await evaluate(s);
    expect(r.perBatch.stationFee).toBe(0);
    expect(r.warnings).toContainEqual({ code: 'station_fee_unknown', itemId: 'P' });
  });
});

describe('missing prices', () => {
  test('given no price for B in Martlock, then warnings contains missing_price for B in Martlock', async () => {
    const s = handComputedCase();
    removePrice(s, 'B', 'Martlock');
    const r = await evaluate(s);
    expect(r.warnings).toContainEqual({ code: 'missing_price', itemId: 'B', city: 'Martlock' });
  });

  test('given no price for B in Martlock, then resourceCost, profit, perUnit and marginPct are null and revenue is still 2760', async () => {
    const s = handComputedCase();
    removePrice(s, 'B', 'Martlock');
    const r = await evaluate(s);
    expect(r.perBatch.resourceCost).toBeNull();
    expect(r.perBatch.profit).toBeNull();
    expect(r.perUnit).toBeNull();
    expect(r.marginPct).toBeNull();
    expect(r.perBatch.revenue).toBe(2760);
  });

  test('given a null sellPriceMin for B in Martlock, then warnings contains missing_price for B and resourceCost is null', async () => {
    const s = handComputedCase();
    setPrice(s, 'B', 'Martlock', { sellPriceMin: null });
    const r = await evaluate(s);
    expect(r.warnings).toContainEqual({ code: 'missing_price', itemId: 'B', city: 'Martlock' });
    expect(r.perBatch.resourceCost).toBeNull();
  });

  test('given no price for P in Martlock, then a missing_price warning names P, revenue, profit, perUnit and marginPct are null and resourceCost is still 2035.2', async () => {
    const s = handComputedCase();
    removePrice(s, 'P', 'Martlock');
    const r = await evaluate(s);
    expect(r.warnings).toContainEqual({ code: 'missing_price', itemId: 'P', city: 'Martlock' });
    expect(r.perBatch.revenue).toBeNull();
    expect(r.perBatch.profit).toBeNull();
    expect(r.perUnit).toBeNull();
    expect(r.marginPct).toBeNull();
    expect(r.perBatch.resourceCost).toBe(2035.2);
  });
});

describe('reliability warnings', () => {
  test("given A's sellPriceMinDate 7 h before now and staleAfterHours 6, then a stale_price warning names A, Martlock and that date, and stale is true", async () => {
    const s = handComputedCase();
    const date = hoursBeforeNow(7);
    setPrice(s, 'A', 'Martlock', { sellPriceMinDate: date });
    s.data.staleAfterHours = 6;
    const r = await evaluate(s);
    expect(r.warnings).toContainEqual({ code: 'stale_price', itemId: 'A', city: 'Martlock', date });
    expect(r.stale).toBe(true);
  });

  test("given A's sellPriceMinDate 5 h before now and staleAfterHours 6, then there is no stale_price warning and stale is false", async () => {
    const s = handComputedCase();
    setPrice(s, 'A', 'Martlock', { sellPriceMinDate: hoursBeforeNow(5) });
    s.data.staleAfterHours = 6;
    const r = await evaluate(s);
    expect(warningsOf(r, 'stale_price')).toEqual([]);
    expect(r.stale).toBe(false);
  });

  test('given B count24h 3, then warnings contains low_volume for B in Martlock with count 3', async () => {
    const s = handComputedCase();
    setPrice(s, 'B', 'Martlock', { count24h: 3 });
    const r = await evaluate(s);
    expect(r.warnings).toContainEqual({ code: 'low_volume', itemId: 'B', city: 'Martlock', count: 3 });
  });

  test('given B count24h 10, then there is no low_volume warning', async () => {
    const s = handComputedCase();
    setPrice(s, 'B', 'Martlock', { count24h: 10 });
    const r = await evaluate(s);
    expect(warningsOf(r, 'low_volume')).toEqual([]);
  });

  test('given A also has a stale price in Lymhurst but buyCity is Martlock, then no warning names Lymhurst', async () => {
    const s = handComputedCase();
    setPrice(s, 'A', 'Lymhurst', { sellPriceMin: 90, sellPriceMinDate: hoursBeforeNow(48), count24h: 1 });
    const r = await evaluate(s);
    expect((r.warnings as any[]).filter((w) => w.city === 'Lymhurst')).toEqual([]);
  });
});

test('given the hand-computed case, then tree.itemId is P, its children are A then B, and A has quantity 8, returnRate 0.152, mode buy, unitCost 100 and its Martlock date', async () => {
  const s = handComputedCase();
  const r = await evaluate(s);
  expect(r.tree.itemId).toBe('P');
  expect(treeChildIds(r)).toEqual(['A', 'B']);
  const a = treeChild(r, 'A');
  expect(a.quantity).toBe(8);
  expect(a.returnRate).toBe(0.152);
  expect(a.mode).toBe('buy');
  expect(a.unitCost).toBe(100);
  expect(a.price.date).toBe(s.data.prices.A.Martlock.sellPriceMinDate);
});

describe('given batches 10 and A also priced 90 in Lymhurst', () => {
  function scenario() {
    const s = handComputedCase();
    s.input.batches = 10;
    setPrice(s, 'A', 'Lymhurst', { sellPriceMin: 90, sellPriceMinDate: hoursBeforeNow(1) });
    return s;
  }

  test('then the shopping list row for A has quantity 68 (ceil 67.84)', async () => {
    expect(shoppingRow(await evaluate(scenario()), 'A').quantity).toBe(68);
  });

  test("then its cities are Martlock (100, cost 6800) then Lymhurst (90, cost 6120), in the key order of data.prices['A']", async () => {
    const row = shoppingRow(await evaluate(scenario()), 'A');
    expect((row.cities as any[]).map((c) => ({ city: c.city, unitPrice: c.unitPrice, cost: c.cost }))).toEqual([
      { city: 'Martlock', unitPrice: 100, cost: 6800 },
      { city: 'Lymhurst', unitPrice: 90, cost: 6120 },
    ]);
  });

  test('then its cheapestCity is Lymhurst', async () => {
    expect(shoppingRow(await evaluate(scenario()), 'A').cheapestCity).toBe('Lymhurst');
  });
});

describe('errors', () => {
  test('given rrr_base removed from constants, then it throws a CraftError with code constants_missing', async () => {
    const s = handComputedCase();
    removeConstant(s, 'rrr_base');
    expect(await evaluationError(s)).toEqual({ isCraftError: true, code: 'constants_missing' });
  });

  test('given an itemId absent from data.recipes, then it throws a CraftError with code recipe_not_found', async () => {
    const s = handComputedCase();
    s.input.itemId = 'NOT_A_RECIPE';
    expect(await evaluationError(s)).toEqual({ isCraftError: true, code: 'recipe_not_found' });
  });

  test('CONSTANT_KEYS lists the 10 constant key names', async () => {
    const keys = await constantKeys();
    expect(Array.isArray(keys)).toBe(true);
    expect([...(keys as string[])].sort()).toEqual(
      [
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
      ].sort(),
    );
  });
});

describe('purity', () => {
  test('given the same input and data, when evaluateCraft runs twice, then the results are deep-equal', async () => {
    const s = handComputedCase();
    s.input.batches = 10;
    setPrice(s, 'A', 'Lymhurst', { sellPriceMin: 90, sellPriceMinDate: hoursBeforeNow(1) });
    expect(await evaluate(s)).toEqual(await evaluate(s));
  });

  test('given a result, then no field of it equals input.now', async () => {
    const s = handComputedCase();
    setPrice(s, 'A', 'Martlock', { sellPriceMinDate: hoursBeforeNow(7) });
    const r = await evaluate(s);
    expect(leafValues(r)).not.toContain(s.input.now);
    expect(keyNames(r)).not.toContain('now');
  });

  test('given src/lib/calc/craft.ts, then none of its imports points to lib/server, importer/ or paraglide', () => {
    const imports = craftImports();
    expect(imports.filter((i) => /lib\/server|importer\/|paraglide/.test(i))).toEqual([]);
  });

  test('given src/lib/calc/craft.ts, then it calls neither Date.now nor new Date() without an argument', () => {
    const src = craftSourceCode();
    expect(src).not.toMatch(/\bDate\s*\.\s*now\b/);
    expect(src).not.toMatch(/\bnew\s+Date\s*\(\s*\)/);
    expect(src).not.toMatch(/\bnew\s+Date\b\s*(?![\s(])/);
  });
});
