// #88: the Forge page over HTTP, on the built app (BASE_URL: PRICE_CACHE_SECONDS=0, STALE_AFTER_HOURS=6) with a database
// imported from tests/fixtures/dumps (PAGE_DB_URL). Every test starts from "the page setup".
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { evaluateCraftOverHttp } from '../support/craft-api.ts';
import {
  allTexts,
  BAG_QUERY,
  displayName,
  digitsOf,
  formatted,
  hasTestId,
  inputValue,
  openCraft,
  optionHrefs,
  secondsAgo,
  seedPageSetup,
  selectedCity,
  selectedStrategy,
  shown,
  utcStamp,
  visibleText,
} from '../support/craft-page.ts';
import { connect, type Sql } from '../support/db.ts';
import { makeImport } from '../support/importer.ts';
import { watchlistRows } from '../support/watchlist.ts';

let sql: Sql;

beforeAll(async () => {
  const url = process.env.PAGE_DB_URL ?? '';
  if (!url) throw new Error('PAGE_DB_URL is not set: run.sh could not start the test database');
  sql = connect(url);
  const imp = await makeImport(url);
  if (imp.code !== 0) console.error(imp.stdout, imp.stderr);
  expect(imp.code).toBe(0);
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});
beforeEach(async () => {
  await seedPageSetup(sql);
});

/** What POST /api/craft/evaluate returns for the story's main view. */
async function apiBag() {
  const r = await evaluateCraftOverHttp(process.env.BASE_URL!, {
    itemId: 'T4_BAG',
    batches: 10,
    craftCity: 'Martlock',
    server: 'europe',
  });
  expect(r.status).toBe(200);
  return r.body;
}
const signed = (v: number, lang: 'en' | 'fr') => (v < 0 ? '-' : '+') + formatted(Math.abs(v), lang);

test('given the page setup, GET /en/craft is 200 with Bridgewatch, batches 1 and no result', async () => {
  const page = await openCraft('en');
  expect(page.status).toBe(200);
  expect(selectedCity(page, 'craft-city-select')).toBe('Bridgewatch');
  expect(inputValue(page, 'craft-batches')).toBe('1');
  expect(hasTestId(page, 'craft-result')).toBe(false);
});

describe('GET /en/craft?item=T4_BAG&batches=10&craftCity=Martlock', () => {
  test('is 200 with a result whose craft-profit is the API profit, 2 decimals, with a sign', async () => {
    const api = await apiBag();
    const page = await openCraft('en', BAG_QUERY);
    expect(page.status).toBe(200);
    expect(hasTestId(page, 'craft-result')).toBe(true);
    const text = shown(page, 'craft-profit')!;
    const candidates = [api.total.profit, api.perBatch.profit].map((v: number) => signed(v, 'en'));
    expect(candidates.some((c: string) => text.replace(/\s/g, '').includes(c.replace(/\s/g, '')))).toBe(true);
  });

  test('in /en and /fr the inputs, the profit and the margin are the same and the French page is in French', async () => {
    const en = await openCraft('en', BAG_QUERY);
    const fr = await openCraft('fr', BAG_QUERY);
    expect(fr.status).toBe(200);
    for (const page of [en, fr]) {
      expect(inputValue(page, 'craft-item-input')).toBe('T4_BAG');
      expect(inputValue(page, 'craft-batches')).toBe('10');
      expect(selectedCity(page, 'craft-city-select')).toBe('Martlock');
    }
    expect(digitsOf(shown(fr, 'craft-profit'))).toBe(digitsOf(shown(en, 'craft-profit')));
    expect(digitsOf(shown(fr, 'craft-margin'))).toBe(digitsOf(shown(en, 'craft-margin')));
    expect(digitsOf(shown(en, 'craft-profit')).length).toBeGreaterThan(0);
    expect(visibleText(fr)).toMatch(/\bObjet\b/);
    expect(visibleText(en)).toMatch(/\bItem\b/);
    expect(visibleText(en)).not.toMatch(/\bObjet\b/);
  });

  test('the French page writes numbers with the French decimal separator', async () => {
    const api = await apiBag();
    const fr = await openCraft('fr', BAG_QUERY);
    const text = shown(fr, 'craft-profit')!.replace(/\s/g, '');
    const candidates = [api.total.profit, api.perBatch.profit].map((v: number) => formatted(Math.abs(v), 'fr').replace(/\s/g, ''));
    expect(candidates.some((c: string) => text.includes(c))).toBe(true);
  });
});

describe('stale prices', () => {
  test('given T4_CLOTH in Martlock dated 8 h ago, the stale banner and a warning with the name, city and date are shown', async () => {
    const eightHoursAgo = secondsAgo(8);
    await seedPageSetup(sql, { clothDate: eightHoursAgo });
    const page = await openCraft('en', 'item=T4_BAG&craftCity=Martlock');
    expect(page.status).toBe(200);
    expect(hasTestId(page, 'craft-stale-banner')).toBe(true);
    const name = await displayName(sql, 'T4_CLOTH', 'en');
    const warnings = allTexts(page, 'craft-warning');
    expect(
      warnings.some((w) => w.includes(name) && w.includes('Martlock') && w.includes(utcStamp(eightHoursAgo))),
    ).toBe(true);
  });

  test('given fresh prices, there is no stale banner', async () => {
    const page = await openCraft('en', 'item=T4_BAG&craftCity=Martlock');
    expect(page.status).toBe(200);
    expect(hasTestId(page, 'craft-result')).toBe(true);
    expect(hasTestId(page, 'craft-stale-banner')).toBe(false);
  });
});

describe('profit and loss', () => {
  test('given a sale price below the costs (T4_BAG buy 100), craft-profit starts with a minus and the loss text shows', async () => {
    await seedPageSetup(sql, { bagBuy: 100 });
    const page = await openCraft('en', 'item=T4_BAG&craftCity=Martlock');
    expect(page.status).toBe(200);
    expect(shown(page, 'craft-profit')!).toMatch(/^[-−]/);
    expect(shown(page, 'craft-result')!).toMatch(/loss/i);
  });

  test('given T4_BAG buy 3,000, craft-profit starts with a plus', async () => {
    const page = await openCraft('en', 'item=T4_BAG&craftCity=Martlock');
    expect(shown(page, 'craft-profit')!).toMatch(/^\+/);
  });
});

describe('item text that is not a craftable id', () => {
  test('item=bag shows no result and candidates linking to /en/craft?item=T4_BAG', async () => {
    const page = await openCraft('en', 'item=bag');
    expect(page.status).toBe(200);
    expect(hasTestId(page, 'craft-result')).toBe(false);
    expect(optionHrefs(page)).toContain('/en/craft?item=T4_BAG');
  });

  test('item=zzzz shows no candidate and an empty state text', async () => {
    const page = await openCraft('en', 'item=zzzz');
    expect(page.status).toBe(200);
    expect(hasTestId(page, 'craft-item-option')).toBe(false);
    expect(hasTestId(page, 'craft-result')).toBe(false);
    expect(hasTestId(page, 'craft-item-input')).toBe(true);
    expect(visibleText(page)).toMatch(/no (item|match|craftable|result)|nothing|not found|found/i);
  });
});

test('given an empty watchlist, the page adds T4_BAG, T4_CLOTH and T4_LEATHER with priority normal', async () => {
  await sql`truncate watchlist`;
  const page = await openCraft('en', 'item=T4_BAG&craftCity=Martlock');
  expect(page.status).toBe(200);
  for (const id of ['T4_BAG', 'T4_CLOTH', 'T4_LEATHER']) {
    const rows = await watchlistRows(sql, id);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.priority === 'normal')).toBe(true);
  }
});

test('given invalid parameters, the page is 200 and the form shows batches 1, Bridgewatch and instant', async () => {
  const page = await openCraft('en', 'item=T4_BAG&batches=0&craftCity=Nowhere&buy=later');
  expect(page.status).toBe(200);
  expect(inputValue(page, 'craft-batches')).toBe('1');
  expect(selectedCity(page, 'craft-city-select')).toBe('Bridgewatch');
  expect(selectedStrategy(page, 'buy')).toBe('instant');
});
