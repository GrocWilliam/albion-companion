// #121 criteria on src/lib/calc/build.ts, called directly (no server, network or database).
import { describe, expect, test } from 'bun:test';
import {
  buildImports,
  buildSource,
  compare,
  compareRow,
  costOfBuild,
  gear,
  hoursBefore,
  powerOfBuild,
  statColumn,
  statsOfBuild,
  type Column,
} from '../support/build-calc.ts';

const col = (itemPower: number | null): Column => ({ itemPower, stats: [] });

describe('buildItemPower', () => {
  test('given one main hand T4.0 quality 1, then it returns 700', async () => {
    expect(await powerOfBuild([gear('mainhand', 4, 0, 1)])).toBe(700);
  });
  test('given a two-handed T6.0 main hand and a T4.0 head, then it returns 833.33', async () => {
    expect(await powerOfBuild([gear('mainhand', 6, 0, 1, true), gear('head', 4, 0, 1)])).toBe(833.33);
  });
  test('given a T4.0 head and a T5.1 quality-5 armor, then it returns 850', async () => {
    expect(await powerOfBuild([gear('head', 4, 0, 1), gear('armor', 5, 1, 5)])).toBe(850);
  });
  test('given only a bag and a potion, then it returns null', async () => {
    expect(await powerOfBuild([gear('bag', 8, 0, 5), gear('potion', 8, 0, 5)])).toBeNull();
  });
  test('given gear plus bag, mount and food, then they are ignored', async () => {
    const items = [gear('head', 4, 0, 1), gear('bag', 8, 3, 5), gear('mount', 8, 0, 5), gear('food', 8, 0, 5)];
    expect(await powerOfBuild(items)).toBe(700);
  });
});

describe('buildStats', () => {
  test('given two items sharing a STAT_FIELDS key (3 and 4.5), then one entry sums to 7.5 with its theme', async () => {
    const stats = await statsOfBuild([
      { slot: 'head', twoHanded: false, values: { physicalarmor: 3 } },
      { slot: 'armor', twoHanded: false, values: { physicalarmor: 4.5 } },
    ]);
    expect(stats.filter((s) => s.key === 'physicalarmor')).toEqual([
      { theme: 'defence', key: 'physicalarmor', value: 7.5 },
    ]);
  });
  test('given a key that is not in STAT_FIELDS, then it does not appear', async () => {
    const stats = await statsOfBuild([
      { slot: 'head', twoHanded: false, values: { physicalarmor: 3, notastat: 9 } },
    ]);
    expect(stats.map((s) => s.key)).not.toContain('notastat');
    expect(stats.map((s) => s.key)).toContain('physicalarmor');
  });
  test('given a two-handed weapon, then it counts once', async () => {
    const stats = await statsOfBuild([{ slot: 'mainhand', twoHanded: true, values: { attackdamage: 10 } }]);
    expect(stats.find((s) => s.key === 'attackdamage')?.value).toBe(10);
  });
  test('given several keys, then they are sorted by THEMES order, then by key', async () => {
    const stats = await statsOfBuild([
      {
        slot: 'head',
        twoHanded: false,
        values: { weight: 1, movespeedbonus: 2, physicalarmor: 3, hitpointsmax: 4, attackdamage: 5 },
      },
    ]);
    expect(stats.map((s) => s.key)).toEqual([
      'attackdamage',
      'hitpointsmax',
      'physicalarmor',
      'movespeedbonus',
      'weight',
    ]);
    expect(stats.map((s) => s.theme)).toEqual(['offence', 'defence', 'defence', 'movement', 'other']);
  });
});

describe('buildCost', () => {
  const lines = (prices: [number | null, number | null][]) =>
    prices.map(([price, h], i) => ({
      slot: ['mainhand', 'head', 'armor'][i]!,
      itemId: `ITEM_${i}`,
      price,
      date: h === null ? null : hoursBefore(h),
    }));

  test('given fresh, stale and null prices (6 h), then total 1000, partial, stale ones excluded', async () => {
    const cost = await costOfBuild(
      lines([
        [1000, 1],
        [500, 10],
        [null, null],
      ]),
      6,
    );
    expect(cost.total).toBe(1000);
    expect(cost.partial).toBe(true);
    expect(cost.items.map((i) => i.itemId)).toEqual(['ITEM_0', 'ITEM_1', 'ITEM_2']);
    expect(cost.items[0]).toMatchObject({ slot: 'mainhand', price: 1000, stale: false, excluded: false });
    expect(cost.items[1]).toMatchObject({ price: 500, stale: true, excluded: true });
    expect(cost.items[2]).toMatchObject({ price: null, stale: true, excluded: true });
  });
  test('given all prices fresh, then partial is false and total is their sum', async () => {
    const cost = await costOfBuild(
      lines([
        [1000, 1],
        [500, 2],
        [250, 3],
      ]),
      6,
    );
    expect(cost.partial).toBe(false);
    expect(cost.total).toBe(1750);
  });
  test('given no usable price, then total is 0', async () => {
    const cost = await costOfBuild(lines([[null, null]]), 6);
    expect(cost.total).toBe(0);
    expect(cost.partial).toBe(true);
  });
});

describe('compareBuilds', () => {
  test('given item powers 700, 800, 700, null with ref 0, then the itemPower row', async () => {
    const rows = await compare([col(700), col(800), col(700), col(null)], 0);
    expect(rows[0]!.key).toBe('itemPower');
    expect(rows[0]!.theme).toBeNull();
    expect(rows[0]!.values).toEqual([700, 800, 700, null]);
    expect(rows[0]!.diffs).toEqual([null, { abs: 100, pct: 14.29 }, { abs: 0, pct: 0 }, null]);
    expect(rows[0]!.best).toEqual([1]);
  });
  test('given a lower-is-better field 10 and 8 (ref 0), then best is [1] and the diff is -2 / -20%', async () => {
    const row = await compareRow([statColumn('weight', 'other', 10), statColumn('weight', 'other', 8)], 0, 'weight');
    expect(row.best).toEqual([1]);
    expect(row.diffs[1]).toEqual({ abs: -2, pct: -20 });
  });
  test('given a higher-is-better field, then the highest wins', async () => {
    const row = await compareRow(
      [statColumn('physicalarmor', 'defence', 10), statColumn('physicalarmor', 'defence', 8)],
      0,
      'physicalarmor',
    );
    expect(row.best).toEqual([0]);
  });
  test('given equal values 5 and 5, then best is [0, 1]', async () => {
    const row = await compareRow(
      [statColumn('physicalarmor', 'defence', 5), statColumn('physicalarmor', 'defence', 5)],
      0,
      'physicalarmor',
    );
    expect(row.best).toEqual([0, 1]);
  });
  test('given a reference value 0 and another 3, then the diff is {abs: 3, pct: null}', async () => {
    const row = await compareRow(
      [statColumn('physicalarmor', 'defence', 0), statColumn('physicalarmor', 'defence', 3)],
      0,
      'physicalarmor',
    );
    expect(row.diffs[1]).toEqual({ abs: 3, pct: null });
  });
  test('given a column lacking the stat, then its value and diff are null', async () => {
    const row = await compareRow(
      [statColumn('physicalarmor', 'defence', 4), statColumn('physicalarmor', 'defence', null)],
      0,
      'physicalarmor',
    );
    expect(row.values).toEqual([4, null]);
    expect(row.diffs).toEqual([null, null]);
    expect(row.theme).toBe('defence');
  });
  test('given stat keys across columns, then rows follow the itemPower row in THEMES/key order', async () => {
    const rows = await compare(
      [
        { itemPower: 1, stats: [{ theme: 'other', key: 'weight', value: 1 }] },
        { itemPower: 1, stats: [{ theme: 'offence', key: 'attackdamage', value: 1 }] },
      ],
      0,
    );
    expect(rows.map((r) => r.key)).toEqual(['itemPower', 'attackdamage', 'weight']);
  });
  test('given ref 4 on 2 columns, then it throws a RangeError', async () => {
    await expect(compare([col(1), col(2)], 4)).rejects.toBeInstanceOf(RangeError);
  });
});

describe('src/lib/calc/build.ts source', () => {
  test('given the source, then it imports only itemPower, buildFields and age, never lib/server', () => {
    const imports = buildImports();
    expect(imports.join('\n')).not.toMatch(/server/);
    for (const l of imports) expect(l).toMatch(/['"](\.\/itemPower|\.\/buildFields|\.\.\/age)(\.ts)?['"]/);
  });
  test('given the source, then it has no Date.now or new Date(', () => {
    const src = buildSource();
    expect(src).not.toContain('Date.now');
    expect(src).not.toContain('new Date(');
  });
});
