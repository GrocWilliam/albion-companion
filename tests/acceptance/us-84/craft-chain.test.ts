// #84: crafting chain of evaluateCraft (src/lib/calc/craft.ts), called directly.
import { describe, expect, test } from 'bun:test';
import {
  allNodes,
  chainCase,
  cycleCase,
  evaluate,
  evaluationError,
  findNode,
  handComputedCase,
  hoursBeforeNow,
  linearChainCase,
  removePrice,
  selfCycleCase,
  setItemValue,
  setPrice,
  shoppingRow,
  warningsOf,
  withChoices,
} from '../support/craft.ts';

describe('given the chain case with no choices', () => {
  test('then I is bought at 200 and craftable, resourceCost 678.4, X absent, shopping list is I × 4', async () => {
    const r = await evaluate(chainCase());
    const i = findNode(r.tree, 'I');
    expect(i.mode).toBe('buy');
    expect(i.unitCost).toBe(200);
    expect(i.craftable).toBe(true);
    expect(r.perBatch.resourceCost).toBe(678.4);
    expect(findNode(r.tree, 'X')).toBeUndefined();
    expect(r.shoppingList.length).toBe(1);
    expect(r.shoppingList[0].itemId).toBe('I');
    expect(r.shoppingList[0].quantity).toBe(4);
  });
});

describe('given the chain case with choices {I: craft}', () => {
  test('then I is crafted with no price and unitCost 84.8, child X 6.784 at return rate 0.152', async () => {
    const r = await evaluate(withChoices(chainCase(), { I: 'craft' }));
    const i = findNode(r.tree, 'I');
    expect(i.mode).toBe('craft');
    expect(i.price).toBeUndefined();
    expect(i.unitCost).toBeCloseTo(84.8, 6);
    expect(i.children.length).toBe(1);
    expect(i.children[0].itemId).toBe('X');
    expect(i.children[0].quantity).toBeCloseTo(6.784, 6);
    expect(i.children[0].returnRate).toBeCloseTo(0.152, 6);
  });

  test('then resourceCost is 287.64 and the shopping list is X × 6 only', async () => {
    const r = await evaluate(withChoices(chainCase(), { I: 'craft' }));
    expect(r.perBatch.resourceCost).toBe(287.64);
    expect(r.shoppingList.length).toBe(1);
    expect(r.shoppingList[0].itemId).toBe('X');
    expect(r.shoppingList[0].quantity).toBe(6);
    expect(shoppingRow(r, 'I')).toBeUndefined();
  });

  test('when evaluated twice, then the results are deep-equal', async () => {
    const s = withChoices(chainCase(), { I: 'craft' });
    expect(await evaluate(s)).toEqual(await evaluate(s));
  });
});

describe('prices of a crafted chain', () => {
  test('given no price at all for I, then no missing_price for I and profit is not null', async () => {
    const s = withChoices(chainCase(), { I: 'craft' });
    delete s.data.prices.I;
    const r = await evaluate(s);
    expect(warningsOf(r, 'missing_price').filter((w) => w.itemId === 'I')).toEqual([]);
    expect(r.perBatch.profit).not.toBeNull();
  });

  test('given no price for X in Martlock, then missing_price warns for X and profit is null', async () => {
    const s = withChoices(chainCase(), { I: 'craft' });
    removePrice(s, 'X', 'Martlock');
    const r = await evaluate(s);
    expect(r.warnings).toContainEqual({ code: 'missing_price', itemId: 'X', city: 'Martlock' });
    expect(r.perBatch.profit).toBeNull();
  });

  test('given X price stale, then stale_price warns for X with its date and stale is true', async () => {
    const s = withChoices(chainCase(), { I: 'craft' });
    const old = hoursBeforeNow(30);
    setPrice(s, 'X', 'Martlock', { sellPriceMinDate: old });
    const r = await evaluate(s);
    const w = warningsOf(r, 'stale_price').filter((x) => x.itemId === 'X');
    expect(w.length).toBe(1);
    expect(w[0].date).toBe(old);
    expect(r.stale).toBe(true);
  });
});

describe('station fee of a crafted node', () => {
  // The story writes "I itemValue 10 ... 10 × 0.1125 × 400 / 100" = 129.8, but that product is 4.5. 84.8 + 45 = 129.8
  // needs itemValue 100 (100 × 0.1125 × 400 / 100 = 45): the rule is tested with that consistent value.
  test('given I itemValue 100, then I unitCost is 129.8', async () => {
    const s = withChoices(chainCase(), { I: 'craft' });
    setItemValue(s, 'I', 100);
    const r = await evaluate(s);
    expect(findNode(r.tree, 'I').unitCost).toBeCloseTo(129.8, 6);
  });

  test('given I itemValue null and no derivable value, then station_fee_unknown warns for I', async () => {
    const s = withChoices(chainCase(), { I: 'craft' });
    setItemValue(s, 'I', null);
    const r = await evaluate(s);
    expect(warningsOf(r, 'station_fee_unknown').some((w) => w.itemId === 'I')).toBe(true);
  });
});

describe('choices that cannot apply', () => {
  test('given {X: craft} but X has no recipe, then X stays bought and the result equals the no-choice result', async () => {
    const base = await evaluate(chainCase());
    const r = await evaluate(withChoices(chainCase(), { X: 'craft' }));
    expect(r).toEqual(base);
  });
});

describe('cycles', () => {
  test('given P = I × 4, I = J, J = I and {I: craft, J: craft}, then recipe_cycle', async () => {
    const e = await evaluationError(withChoices(cycleCase(), { I: 'craft', J: 'craft' }));
    expect(e?.isCraftError).toBe(true);
    expect(e?.code).toBe('recipe_cycle');
  });

  test('given the same recipes and {I: craft} only, then it returns with J bought', async () => {
    const r = await evaluate(withChoices(cycleCase(), { I: 'craft' }));
    expect(findNode(r.tree, 'I').mode).toBe('craft');
    expect(findNode(r.tree, 'J').mode).toBe('buy');
  });

  test('given P = P × 1, then recipe_cycle', async () => {
    const e = await evaluationError(selfCycleCase());
    expect(e?.isCraftError).toBe(true);
    expect(e?.code).toBe('recipe_cycle');
  });
});

describe('depth limit', () => {
  test('given a chain P → L1 … L6 with every Lk craft, then L5 is bought, not craftable, childless; L4 is crafted; nothing deeper', async () => {
    const r = await evaluate(linearChainCase());
    const l5 = findNode(r.tree, 'L5');
    expect(l5.mode).toBe('buy');
    expect(l5.craftable).toBe(false);
    expect(l5.children).toEqual([]);
    expect(findNode(r.tree, 'L4').mode).toBe('craft');
    expect(findNode(r.tree, 'L6')).toBeUndefined();
    expect(allNodes(r.tree).length).toBe(6);
  });
});

describe('single level unchanged', () => {
  test('given the hand-computed case, then 2035.2, 2760, 724.8 and 35.61', async () => {
    const r = await evaluate(handComputedCase());
    expect(r.perBatch.resourceCost).toBe(2035.2);
    expect(r.perBatch.revenue).toBe(2760);
    expect(r.perBatch.profit).toBe(724.8);
    expect(r.marginPct).toBe(35.61);
  });
});
