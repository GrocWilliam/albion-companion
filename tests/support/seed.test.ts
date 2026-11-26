import { describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { AODP_FIXTURES } from './fake-aodp.ts';
import { PAGES } from './pages.ts';
import { COLLECTOR_BIN, formatAodpDate, parseAodpDate, prepareFixtures, readAodpFixtures, seedE2e } from './seed.ts';

const HOUR = 3_600_000;
const NOW = Date.parse('2026-12-01T12:00:00Z');
const CRAFTING = ['Bridgewatch', 'Caerleon', 'Fort Sterling', 'Lymhurst', 'Martlock', 'Thetford', 'Brecilien'];

const prepared = () =>
  prepareFixtures(readAodpFixtures(AODP_FIXTURES), {
    now: NOW,
    fresh: { itemIds: ['T4_CLOTH'], cities: CRAFTING },
    capital: 'Caerleon',
    capitalIds: ['T5_MAIN_SWORD', 'T4_BAG', 'T4_NEW'],
    prices: () => 100,
  });
const dates = (r: Record<string, unknown>) =>
  ['sell_price_min_date', 'sell_price_max_date', 'buy_price_min_date', 'buy_price_max_date'].map((k) => String(r[k]));

describe('prepareFixtures', () => {
  test('the newest T4_BAG date outside the Black Market is now − 1 h and no price date is later', () => {
    const f = prepared();
    const bag = f.prices.filter((r) => r.item_id === 'T4_BAG' && r.city !== 'Black Market');
    const newest = Math.max(
      ...bag
        .flatMap(dates)
        .filter((d) => !d.startsWith('0001'))
        .map(parseAodpDate),
    );
    expect(newest).toBe(NOW - HOUR);
    const all = f.prices.flatMap(dates).filter((d) => !d.startsWith('0001'));
    expect(Math.max(...all.map(parseAodpDate))).toBe(NOW - HOUR);
  });

  test('Black Market dates are now − 30 h, 0001-01-01 dates stay, and T4_BAG gets a Black Market buy order', () => {
    const f = prepared();
    const bm = f.prices.filter((r) => r.city === 'Black Market');
    for (const d of bm.flatMap(dates)) {
      if (!d.startsWith('0001')) expect(d).toBe(formatAodpDate(NOW - 30 * HOUR));
    }
    expect(f.prices.some((r) => dates(r).includes('0001-01-01T00:00:00'))).toBe(true);
    const bag = bm.find((r) => r.item_id === 'T4_BAG' && r.quality === 1)!;
    expect(bag.buy_price_max).toBeGreaterThan(5110);
  });

  test('history and gold end at now − 1 h, keeping their spacing', () => {
    const f = prepared();
    const gold = f.gold.map((g) => parseAodpDate(g.timestamp));
    expect(Math.max(...gold)).toBe(NOW - HOUR);
    expect(gold[1] - gold[0]).toBe(HOUR);
    const h1 = f.history[1].flatMap((r) => r.data.map((d) => parseAodpDate(d.timestamp)));
    expect(Math.max(...h1)).toBe(NOW - HOUR);
    const h24 = f.history[24].flatMap((r) => r.data.map((d) => parseAodpDate(d.timestamp)));
    expect(Math.max(...h24)).toBe(NOW - 24 * HOUR);
    // The 6 h series ends at now − 1 h too, so a 24 h window holds all its points.
    const h6 = f.history[6].flatMap((r) => r.data.map((d) => parseAodpDate(d.timestamp)));
    expect(Math.max(...h6)).toBe(NOW - HOUR);
    expect(Math.min(...h6)).toBeGreaterThan(NOW - 24 * HOUR);
  });

  test('fresh rows in every crafting city, capital rows only when missing, buy orders for T4_BAG', () => {
    const f = prepared();
    const cloth = f.prices.filter((r) => r.item_id === 'T4_CLOTH' && r.quality === 1);
    expect(cloth.map((r) => r.city).sort()).toEqual([...CRAFTING].sort());
    for (const r of cloth) expect(r.sell_price_min_date).toBe(formatAodpDate(NOW - HOUR));
    expect(f.prices.filter((r) => r.item_id === 'T5_MAIN_SWORD' && r.city === 'Caerleon')).toHaveLength(1);
    expect(f.prices.filter((r) => r.item_id === 'T4_NEW' && r.city === 'Caerleon')).toHaveLength(1);
    const martlock = f.prices.find((r) => r.item_id === 'T4_BAG' && r.city === 'Martlock' && r.quality === 1)!;
    expect(martlock.buy_price_max).toBeGreaterThan(0);
  });
});

test('PAGES lists 12 pages with distinct names, paths without a language prefix', () => {
  const pages = PAGES({
    itemId: 'T4_BAG',
    craftItemId: 'T4_BAG',
    intermediateId: 'T4_LEATHER',
    buildSlugs: ['aaaaaaaa', 'bbbbbbbb'],
    category: 'bags',
  });
  expect(pages).toHaveLength(12);
  expect(new Set(pages.map((p) => p.name)).size).toBe(12);
  for (const p of pages) expect(p.path.startsWith('/en') || p.path.startsWith('/fr')).toBe(false);
  expect(pages.find((p) => p.name === 'compare')!.path).toBe('/builds/compare?ids=aaaaaaaa,bbbbbbbb');
});

test.skipIf(existsSync(COLLECTOR_BIN))('seedE2e without build/collector rejects naming make build', async () => {
  await expect(seedE2e('postgres://nobody@127.0.0.1:1/none')).rejects.toThrow(/build\/collector.*make build/);
});
