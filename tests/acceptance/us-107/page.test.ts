// #107: the ranking page over HTTP. RANKP_URL: PRICE_CACHE_SECONDS=0, STALE_AFTER_HOURS=6 on RANKP_DB_URL (imported
// fixture dumps, Martlock bag prices of us-105/given.ts).
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { storedNames } from '../support/catalog.ts';
import type { Sql } from '../support/db.ts';
import { shown, digitsOf, formatted } from '../support/craft-page.ts';
import { getRanking, seedCraftableCategory } from '../support/ranking.ts';
import {
  fmt, hasTestId, headerLinks, noPriceTexts, openForge, openRanking, pathOf, paramsOf, rankingRows, rowLinks,
  selectOptions, selectedValue, staleTexts,
} from '../support/ranking-page.ts';
import { ago, appUrl, BAGS, openImportedDb, seedBagPrices } from '../us-105/given.ts';

let sql: Sql;
const app = () => appUrl('RANKP_URL');
const Q = 'category=bags&craftCity=Martlock';

beforeAll(async () => {
  sql = await openImportedDb('RANKP_DB_URL');
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});

const hasDigit = (s: string) => /\d/.test(s);

describe('no category', () => {
  test('GET /en/craft/ranking is 200 with the three selects (bags offered) and no ranking-table', async () => {
    const page = await openRanking(app(), 'en');
    expect(page.status).toBe(200);
    const cats = selectOptions(page, 'ranking-category-select');
    expect(cats).not.toBeNull();
    expect(cats!.map((o) => o.value)).toContain('bags');
    expect(selectOptions(page, 'ranking-city-select')).not.toBeNull();
    expect(selectOptions(page, 'ranking-sort-select')).not.toBeNull();
    expect(hasTestId(page, 'ranking-table')).toBe(false);
    expect(hasTestId(page, 'ranking-row')).toBe(false);
  });

  test('the category options are labelled with the market page labels (Bags / Sacs) and the craft city select holds the 7 crafting cities', async () => {
    const en = await openRanking(app(), 'en');
    expect(selectOptions(en, 'ranking-category-select')!.find((o) => o.value === 'bags')!.label).toBe('Bags');
    const fr = await openRanking(app(), 'fr');
    const frLabel = selectOptions(fr, 'ranking-category-select')!.find((o) => o.value === 'bags')!.label;
    expect(frLabel).not.toBe('');
    expect(frLabel).not.toBe('bags');
    const cities = selectOptions(en, 'ranking-city-select')!.map((o) => o.value).filter((v) => v !== '');
    expect(cities.length).toBe(7);
    expect(cities).toContain('Martlock');
    expect(cities).toContain('Bridgewatch');
    expect(cities).not.toContain('Black Market');
  });
});

describe('the Martlock bags ranking', () => {
  test('sort=profit shows 5 rows T4..T8, each priced row with the API profit per batch, per unit and margin, the others the no-price text', async () => {
    const api = await getRanking(app(), { category: 'bags', craftCity: 'Martlock', sort: 'profit' });
    expect(api.items.map((i) => i.itemId)).toEqual(['T4_BAG', 'T5_BAG', 'T6_BAG', ...api.items.slice(3).map((i) => i.itemId)]);
    const page = await openRanking(app(), 'en', `${Q}&sort=profit`);
    expect(page.status).toBe(200);
    expect(hasTestId(page, 'ranking-table')).toBe(true);
    const rows = rankingRows(page);
    expect(rows.length).toBe(5);
    expect(api.items.length).toBe(5);
    expect(new Set(api.items.map((i) => i.itemId))).toEqual(new Set(BAGS));
    for (let i = 0; i < 5; i++) {
      const it = api.items[i];
      const row = rows[i];
      expect([it.itemId, row.includes(it.name)]).toEqual([it.itemId, true]);
      if (it.profitPerBatch === null) {
        const rest = row.replace(it.name, '');
        expect([it.itemId, hasDigit(rest)]).toEqual([it.itemId, false]);
        expect([it.itemId, noPriceTexts('en').some((t) => row.includes(t))]).toEqual([it.itemId, true]);
      } else {
        for (const v of [it.profitPerBatch, it.profitPerUnit!, it.margin!]) {
          expect([it.itemId, row.includes(fmt('en', Math.abs(v)))]).toEqual([it.itemId, true]);
        }
        expect(row).toContain('%');
        const abs = fmt('en', Math.abs(it.profitPerBatch));
        const signed = it.profitPerBatch < 0 ? new RegExp(`[-−]\\s?${abs}`) : new RegExp(`\\+\\s?${abs}`);
        expect([it.itemId, signed.test(row)]).toEqual([it.itemId, true]);
      }
    }
    // the given: high positive, low positive, negative
    expect(api.items[0].profitPerBatch!).toBeGreaterThan(api.items[1].profitPerBatch!);
    expect(api.items[1].profitPerBatch!).toBeGreaterThan(0);
    expect(api.items[2].profitPerBatch!).toBeLessThan(0);
  });

  test('sort=margin follows the order of the API sort=margin', async () => {
    const api = await getRanking(app(), { category: 'bags', craftCity: 'Martlock', sort: 'margin' });
    const prof = await getRanking(app(), { category: 'bags', craftCity: 'Martlock', sort: 'profit' });
    expect(api.items.map((i) => i.itemId)).not.toEqual(prof.items.map((i) => i.itemId));
    const rows = rankingRows(await openRanking(app(), 'en', `${Q}&sort=margin`));
    expect(rows.length).toBe(5);
    api.items.forEach((it, i) => expect([it.itemId, rows[i].includes(it.name)]).toEqual([it.itemId, true]));
  });

  test('the sort select shows the sort and the selects show the query', async () => {
    const page = await openRanking(app(), 'en', `${Q}&sort=margin`);
    expect(selectedValue(page, 'ranking-category-select')).toBe('bags');
    expect(selectedValue(page, 'ranking-city-select')).toBe('Martlock');
    expect(selectedValue(page, 'ranking-sort-select')).toBe('margin');
  });

  test('the T4_BAG row links to the Forge with the options (focus on, no premium) and the Forge shows the same profit per batch', async () => {
    const page = await openRanking(app(), 'en', `${Q}&sort=margin&focus=1`);
    const rows = rankingRows(page);
    const links = rowLinks(page);
    const name = (await storedNames(sql, 'T4_BAG'))!.en;
    const i = rows.findIndex((r) => r.includes(name));
    expect(i).toBeGreaterThanOrEqual(0);
    const href = links[i];
    expect(pathOf(href)).toBe('/en/craft');
    expect(paramsOf(href)).toEqual(
      ['item=T4_BAG', 'craftCity=Martlock', 'buy=instant', 'sell=instant', 'focus=1'].sort(),
    );
    const api = await getRanking(app(), { category: 'bags', craftCity: 'Martlock', sort: 'margin', focus: 1 });
    const profit = api.items.find((x) => x.itemId === 'T4_BAG')!.profitPerBatch!;
    expect(rows[i].includes(fmt('en', Math.abs(profit)))).toBe(true);
    const forge = await fetch(app() + href);
    expect(forge.status).toBe(200);
    const shownProfit = shown({ status: 200, html: await forge.text() }, 'craft-profit')!;
    expect(shownProfit).toContain(formatted(Math.abs(profit), 'en'));
    expect(digitsOf(shownProfit)).toBe(digitsOf(formatted(Math.abs(profit), 'en')));
  });

  test('with premium and order strategies the row link carries them, and the Forge profit matches the row', async () => {
    const q = `${Q}&premium=1&buyStrategy=order&sellStrategy=order`;
    const page = await openRanking(app(), 'en', q);
    const rows = rankingRows(page);
    const links = rowLinks(page);
    const name = (await storedNames(sql, 'T5_BAG'))!.en;
    const i = rows.findIndex((r) => r.includes(name));
    expect(paramsOf(links[i])).toEqual(
      ['item=T5_BAG', 'craftCity=Martlock', 'buy=order', 'sell=order', 'premium=1'].sort(),
    );
    const api = await getRanking(app(), {
      category: 'bags', craftCity: 'Martlock', premium: 1, buyStrategy: 'order', sellStrategy: 'order',
    });
    const profit = api.items.find((x) => x.itemId === 'T5_BAG')!.profitPerBatch!;
    const forge = await openForge(app(), 'en', links[i].replace(/^\/en\/craft\?/, ''));
    expect(shown(forge, 'craft-profit')).toContain(formatted(Math.abs(profit), 'en'));
  });

  test('the profit-per-batch header link carries the same parameters with sort=profit; the margin header link sort=margin', async () => {
    const page = await openRanking(app(), 'en', `${Q}&sort=margin&focus=1`);
    const links = headerLinks(page);
    const sorts = (v: string) => links.filter((l) => new URL(l, 'http://x.test').searchParams.get('sort') === v);
    expect(sorts('profit').length).toBe(1);
    expect(sorts('margin').length).toBe(1);
    const want = (v: string) => ['category=bags', 'craftCity=Martlock', 'focus=1', `sort=${v}`].sort();
    expect(paramsOf(sorts('profit')[0], ['offset'])).toEqual(want('profit'));
    expect(paramsOf(sorts('margin')[0], ['offset'])).toEqual(want('margin'));
    expect(pathOf(sorts('profit')[0])).toBe('/en/craft/ranking');
  });
});

describe('stale rows', () => {
  test('a T5_BAG price 7 hours old (stale after 6) gives T5_BAG the stale marker text and no other row', async () => {
    try {
      await seedBagPrices(sql);
      const old = ago(7);
      await sql`update price_snapshots set sell_price_min_date = ${old}, buy_price_max_date = ${old}, fetched_at = ${old}
        where item_id = 'T5_BAG'`;
      const api = await getRanking(app(), { category: 'bags', craftCity: 'Martlock', sort: 'profit' });
      expect(api.items.find((i) => i.itemId === 'T5_BAG')!.stale).toBe(true);
      const rows = rankingRows(await openRanking(app(), 'en', Q));
      const nameOf = async (id: string) => (await storedNames(sql, id))!.en;
      const name5 = await nameOf('T5_BAG');
      const name4 = await nameOf('T4_BAG');
      const t5 = rows.find((r) => r.includes(name5))!;
      expect(staleTexts('en').some((t) => t5.includes(t))).toBe(true);
      const t4 = rows.find((r) => r.includes(name4))!;
      expect(staleTexts('en').some((t) => t4.includes(t))).toBe(false);
    } finally {
      await seedBagPrices(sql);
    }
  });
});

describe('states and fallbacks', () => {
  test('?category=nope shows ranking-empty and no ranking-row', async () => {
    const page = await openRanking(app(), 'en', 'category=nope');
    expect(page.status).toBe(200);
    expect(hasTestId(page, 'ranking-empty')).toBe(true);
    expect(hasTestId(page, 'ranking-row')).toBe(false);
  });

  test('invalid craftCity, sort and offset fall back: 200, the Bridgewatch ranking by profit from the first row', async () => {
    const api = await getRanking(app(), { category: 'bags', craftCity: 'Bridgewatch', sort: 'profit' });
    const page = await openRanking(app(), 'en', 'category=bags&craftCity=Nowhere&sort=foo&offset=-3');
    expect(page.status).toBe(200);
    const rows = rankingRows(page);
    expect(rows.length).toBe(5);
    api.items.forEach((it, i) => expect([it.itemId, rows[i].includes(it.name)]).toEqual([it.itemId, true]));
    expect(selectedValue(page, 'ranking-city-select')).toBe('Bridgewatch');
    expect(selectedValue(page, 'ranking-sort-select')).toBe('profit');
  });

  test('invalid strategies and flags fall back too (200)', async () => {
    const page = await openRanking(app(), 'en', 'category=bags&buyStrategy=x&sellStrategy=y&focus=maybe&premium=2&offset=abc');
    expect(page.status).toBe(200);
    expect(rankingRows(page).length).toBe(5);
  });

  test('/fr/craft/ranking shows the rows with French number formatting', async () => {
    const api = await getRanking(app(), { category: 'bags', craftCity: 'Martlock', sort: 'profit' });
    const page = await openRanking(app(), 'fr', `${Q}&sort=profit`);
    expect(page.status).toBe(200);
    const rows = rankingRows(page);
    expect(rows.length).toBe(5);
    const it = api.items[0];
    expect(rows[0]).toContain(fmt('fr', Math.abs(it.profitPerBatch!)));
    expect(rows[0]).toContain(fmt('fr', Math.abs(it.margin!)));
    expect(pathOf(rowLinks(page)[0])).toBe('/fr/craft');
  });
});

describe('pagination (20 per page) and category labels', () => {
  let ids: string[] = [];
  beforeAll(async () => {
    ids = await seedCraftableCategory(sql, 'zz_page_cat', 25);
  }, 60_000);

  test('offset 0 shows 20 rows, offset=20 the remaining 5, none of the first page again', async () => {
    const first = await openRanking(app(), 'en', 'category=zz_page_cat&craftCity=Martlock');
    expect(first.status).toBe(200);
    const a = rankingRows(first);
    expect(a.length).toBe(20);
    const second = await openRanking(app(), 'en', 'category=zz_page_cat&craftCity=Martlock&offset=20');
    expect(second.status).toBe(200);
    const b = rankingRows(second);
    expect(b.length).toBe(5);
    expect(ids.length).toBe(25);
    const api = await getRanking(app(), { category: 'zz_page_cat', craftCity: 'Martlock', limit: 100 });
    expect(api.items.length).toBe(25);
    api.items.forEach((it, i) => {
      const row = i < 20 ? a[i] : b[i - 20];
      expect([it.itemId, row.includes(it.name)]).toEqual([it.itemId, true]);
    });
  });

  test('a category without a glossary label is offered under its id', async () => {
    const page = await openRanking(app(), 'en');
    const o = selectOptions(page, 'ranking-category-select')!.find((x) => x.value === 'zz_page_cat');
    expect(o?.label).toBe('zz_page_cat');
  });
});
