// #107 (browser) criteria. RANKP_URL: PRICE_CACHE_SECONDS=0, STALE_AFTER_HOURS=6 on RANKP_DB_URL.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { storedNames } from '../support/catalog.ts';
import type { Sql } from '../support/db.ts';
import { rankingTexts, startRankingBrowser } from '../support/ranking-page.ts';
import { appUrl, openImportedDb } from '../us-105/given.ts';

let sql: Sql;
let b: Awaited<ReturnType<typeof startRankingBrowser>>;

beforeAll(async () => {
  sql = await openImportedDb('RANKP_DB_URL');
  b = await startRankingBrowser(appUrl('RANKP_URL'));
}, 120_000);
afterAll(async () => {
  await b?.close();
  await sql?.end({ timeout: 5 });
}, 60_000);

test('reloading keeps the selections and rows; the language switch lands on /fr with the same query, selections and French texts', async () => {
  const v = await b.visitor();
  try {
    const q = 'category=bags&craftCity=Martlock&sort=margin';
    await v.open(`/en/craft/ranking?${q}`);
    const before = await v.rowTexts();
    expect(before.length).toBe(5);
    await v.reload();
    expect([await v.categoryValue(), await v.cityValue(), await v.sortValue()]).toEqual(['bags', 'Martlock', 'margin']);
    expect(await v.rowTexts()).toEqual(before);

    await v.clickLangSwitch();
    await v.waitForPath(`/fr/craft/ranking?${q}`);
    expect(await v.htmlLang()).toBe('fr');
    expect([await v.categoryValue(), await v.cityValue(), await v.sortValue()]).toEqual(['bags', 'Martlock', 'margin']);
    const rows = await v.rowTexts();
    expect(rows.length).toBe(5);
    const names = (await storedNames(sql, 'T5_BAG'))!;
    expect(rows[0]).toContain(names.fr ?? names.en);
    const en = rankingTexts('en');
    const fr = rankingTexts('fr');
    const body = await v.bodyText();
    const frOnly = Object.keys(fr).filter((k) => fr[k] !== en[k] && !fr[k].includes('{') && body.includes(fr[k]));
    expect(frOnly.length).toBeGreaterThan(0);
  } finally {
    await v.close();
  }
});

test('choosing bags and Martlock and submitting puts only the non-empty fields in the URL', async () => {
  const v = await b.visitor();
  try {
    await v.open('/en/craft/ranking');
    await v.chooseCategory('bags');
    await v.chooseCity('Martlock');
    await v.submitForm();
    await v.waitForQuery('category=bags');
    const u = new URL('http://x.test' + v.path());
    expect(u.pathname).toBe('/en/craft/ranking');
    expect(u.searchParams.get('category')).toBe('bags');
    expect(u.searchParams.get('craftCity')).toBe('Martlock');
    for (const [k, val] of u.searchParams.entries()) expect([k, val === '']).toEqual([k, false]);
    expect(u.search).not.toMatch(/=(&|$)/);
    expect((await v.rowTexts()).length).toBe(5);
  } finally {
    await v.close();
  }
});
