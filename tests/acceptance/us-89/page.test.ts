// #89: the crafting tree, the shopping list and the constants version, over HTTP on the built app (BASE_URL:
// PRICE_CACHE_SECONDS=0, STALE_AFTER_HOURS=6) with a database imported from tests/fixtures/dumps (PAGE_DB_URL).
// Every test starts from "the page setup" (seedTreeSetup).
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { evaluateCraftOverHttp, treeChild } from '../support/craft-api.ts';
import {
  allTexts,
  BAG_QUERY,
  digitsOf,
  displayName,
  formatted,
  giveClothARecipe,
  leatherResourceIds,
  nodeText,
  openCraft,
  otherParams,
  removeClothRecipe,
  seedTreeSetup,
  sellDateStamp,
  shoppingRow,
  shown,
  togglesWithCraft,
  treeText,
  wordsAfterCity,
  hasTestId,
} from '../support/craft-page.ts';
import { connect, type Sql } from '../support/db.ts';
import { makeImport } from '../support/importer.ts';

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
  await removeClothRecipe(sql);
  await seedTreeSetup(sql);
});

async function api(choices?: Record<string, 'craft' | 'buy'>) {
  const r = await evaluateCraftOverHttp(process.env.BASE_URL!, {
    itemId: 'T4_BAG',
    batches: 10,
    craftCity: 'Martlock',
    server: 'europe',
    ...(choices ? { choices } : {}),
  });
  expect(r.status).toBe(200);
  return r.body;
}
const signed = (v: number, lang: 'en' | 'fr') => (v < 0 ? '-' : '+') + formatted(Math.abs(v), lang);
const profitMatches = (text: string, body: any) =>
  [body.total.profit, body.perBatch.profit].some((v: number) =>
    text.replace(/\s/g, '').includes(signed(v, 'en').replace(/\s/g, '')),
  );

describe('crafting tree', () => {
  test('given the page setup, craft-tree shows the T4_BAG, T4_CLOTH and T4_LEATHER names, depth-first', async () => {
    const page = await openCraft('en', BAG_QUERY);
    expect(page.status).toBe(200);
    const tree = treeText(page);
    const [bag, cloth, leather] = await Promise.all(['T4_BAG', 'T4_CLOTH', 'T4_LEATHER'].map((i) => displayName(sql, i, 'en')));
    for (const n of [bag, cloth, leather]) expect(tree).toContain(n);
    expect(tree.indexOf(bag)).toBeLessThan(tree.indexOf(cloth));
    expect(tree.indexOf(cloth)).toBeLessThan(tree.indexOf(leather));
  });

  test('the T4_CLOTH node shows its quantity, unit cost 100.00, Martlock and the price date as YYYY-MM-DD HH:mm UTC', async () => {
    const page = await openCraft('en', BAG_QUERY);
    const [cloth, leather] = await Promise.all(['T4_CLOTH', 'T4_LEATHER'].map((i) => displayName(sql, i, 'en')));
    const node = nodeText(treeText(page), cloth, [leather]);
    expect(node).toContain('100.00');
    expect(node).toContain('Martlock');
    expect(node).toContain(await sellDateStamp(sql, 'T4_CLOTH', 'Martlock'));
    expect(node).toMatch(/\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC/);
    const q = treeChild((await api()), 'T4_CLOTH')!.quantity;
    expect(node).toContain(String(q));
  });

  test('in /fr the unit cost is written with the French separators', async () => {
    const page = await openCraft('fr', BAG_QUERY);
    const [cloth, leather] = await Promise.all(['T4_CLOTH', 'T4_LEATHER'].map((i) => displayName(sql, i, 'fr')));
    const node = nodeText(treeText(page), cloth, [leather]);
    expect(node).toContain(formatted(100, 'fr'));
  });

  test('a bought node with no price in buyCity shows a dash as unit cost and a craft-warning names the missing price', async () => {
    const page = await openCraft('en', BAG_QUERY + '&buyCity=Caerleon');
    expect(page.status).toBe(200);
    const [cloth, leather] = await Promise.all(['T4_CLOTH', 'T4_LEATHER'].map((i) => displayName(sql, i, 'en')));
    const node = nodeText(treeText(page), cloth, [leather]);
    expect(node).toMatch(/[-–—]/);
    expect(node).not.toMatch(/\d[.,]\d{2}\b/);
    expect(allTexts(page, 'craft-warning').some((w) => w.includes(cloth))).toBe(true);
  });
});

describe('buy/craft toggles', () => {
  test('given the page setup, T4_LEATHER has a toggle linking to the same URL with craft=T4_LEATHER, other parameters kept', async () => {
    const page = await openCraft('en', BAG_QUERY);
    const links = togglesWithCraft(page, 'T4_LEATHER');
    expect(links.length).toBe(1);
    expect(links[0].pathname).toBe('/en/craft');
    expect(otherParams(links[0])).toEqual(['batches=10', 'craftCity=Martlock', 'item=T4_BAG']);
  });

  test('a node without a recipe (T4_CLOTH) has no toggle', async () => {
    const page = await openCraft('en', BAG_QUERY);
    expect(togglesWithCraft(page, 'T4_CLOTH').length).toBe(0);
  });

  test('given craft=T4_LEATHER, the node shows its recipe resources nested under it, in recipe order', async () => {
    const page = await openCraft('en', BAG_QUERY + '&craft=T4_LEATHER');
    expect(page.status).toBe(200);
    const tree = treeText(page);
    const leather = await displayName(sql, 'T4_LEATHER', 'en');
    const at = tree.indexOf(leather);
    let last = at;
    for (const id of await leatherResourceIds(sql)) {
      const name = await displayName(sql, id, 'en');
      const i = tree.indexOf(name, last + 1);
      expect(i).toBeGreaterThan(last);
      last = i;
    }
  });

  test('given craft=T4_LEATHER, craft-profit is the profit of POST /api/craft/evaluate with choices T4_LEATHER craft', async () => {
    const page = await openCraft('en', BAG_QUERY + '&craft=T4_LEATHER');
    const crafted = await api({ T4_LEATHER: 'craft' });
    const bought = await api();
    const text = shown(page, 'craft-profit')!;
    expect(profitMatches(text, crafted)).toBe(true);
    expect(digitsOf(text)).not.toBe(digitsOf(shown(await openCraft('en', BAG_QUERY), 'craft-profit')));
    expect(crafted.total.profit).not.toBe(bought.total.profit);
  });

  test('given craft=T4_LEATHER, the T4_LEATHER toggle links back to the URL without craft', async () => {
    const page = await openCraft('en', BAG_QUERY + '&craft=T4_LEATHER');
    const links = togglesWithCraft(page, null);
    expect(links.length).toBe(1);
    expect(links[0].pathname).toBe('/en/craft');
    expect(otherParams(links[0])).toEqual(['batches=10', 'craftCity=Martlock', 'item=T4_BAG']);
  });

  describe('with a recipe for T4_CLOTH', () => {
    beforeEach(async () => {
      await giveClothARecipe(sql);
    });
    afterAll(async () => {
      await removeClothRecipe(sql);
    });

    test('given craft=T4_LEATHER,T4_CLOTH, the T4_CLOTH toggle has craft=T4_LEATHER', async () => {
      const page = await openCraft('en', BAG_QUERY + '&craft=T4_LEATHER,T4_CLOTH');
      expect(page.status).toBe(200);
      const links = togglesWithCraft(page, 'T4_LEATHER');
      expect(links.length).toBe(1);
      expect(otherParams(links[0])).toEqual(['batches=10', 'craftCity=Martlock', 'item=T4_BAG']);
    });

    test('given craft=T4_LEATHER, toggling T4_CLOTH on gives craft=T4_CLOTH,T4_LEATHER (sorted)', async () => {
      const page = await openCraft('en', BAG_QUERY + '&craft=T4_LEATHER');
      const links = togglesWithCraft(page, 'T4_CLOTH,T4_LEATHER');
      expect(links.length).toBe(1);
      expect(otherParams(links[0])).toEqual(['batches=10', 'craftCity=Martlock', 'item=T4_BAG']);
    });
  });
});

describe('shopping list', () => {
  const CITIES = ['Lymhurst', 'Martlock'];

  test('has a T4_CLOTH row with the API quantity, a Martlock cost and a Lymhurst cost', async () => {
    const page = await openCraft('en', BAG_QUERY);
    expect(hasTestId(page, 'craft-shopping-list')).toBe(true);
    const cloth = await displayName(sql, 'T4_CLOTH', 'en');
    const row = shoppingRow(page, cloth);
    expect(row).not.toBeNull();
    const entry = (await api()).shoppingList.find((e: any) => e.itemId === 'T4_CLOTH');
    expect(entry.quantity).toBe(Math.ceil(entry.quantity));
    expect(row).toContain(String(entry.quantity));
    for (const c of CITIES) {
      expect(row).toContain(c);
      const city = entry.cities.find((x: any) => x.city === c);
      expect(row).toContain(formatted(city.cost, 'en'));
      expect(row).toContain(formatted(city.unitPrice, 'en'));
    }
    expect(row).toMatch(/\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC/);
  });

  test('Lymhurst is marked cheapest by text, and the mark follows the cheapest city', async () => {
    const cloth = await displayName(sql, 'T4_CLOTH', 'en');
    const a = shoppingRow(await openCraft('en', BAG_QUERY), cloth)!;
    expect(wordsAfterCity(a, 'Lymhurst', CITIES).length).toBeGreaterThan(wordsAfterCity(a, 'Martlock', CITIES).length);
    // Lymhurst dearer than Martlock: the mark moves to Martlock.
    await seedTreeSetup(sql, { lymhurstCloth: 150 });
    const b = shoppingRow(await openCraft('en', BAG_QUERY), cloth)!;
    expect(wordsAfterCity(b, 'Martlock', CITIES).length).toBeGreaterThan(wordsAfterCity(b, 'Lymhurst', CITIES).length);
  });
});

describe('constants version', () => {
  test('reads "Game constants: <constantsVersion of the API>" in /en', async () => {
    const version = (await api()).constantsVersion;
    expect(version).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(shown(await openCraft('en', BAG_QUERY), 'craft-constants-version')).toBe(`Game constants: ${version}`);
  });

  test('reads "Constantes du jeu : <same date>" in /fr', async () => {
    const version = (await api()).constantsVersion;
    expect(shown(await openCraft('fr', BAG_QUERY), 'craft-constants-version')).toBe(`Constantes du jeu : ${version}`);
  });
});
