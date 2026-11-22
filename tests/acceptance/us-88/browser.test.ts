// #88 (browser): language switch keeps the view, reload keeps it, and the form submits a short URL.
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { BAG_QUERY, digitsOf, formatted, seedPageSetup, startCraftBrowser } from '../support/craft-page.ts';
import { evaluateCraftOverHttp } from '../support/craft-api.ts';
import { connect, type Sql } from '../support/db.ts';
import { makeImport } from '../support/importer.ts';

let sql: Sql;
let browser: Awaited<ReturnType<typeof startCraftBrowser>>;

beforeAll(async () => {
  const url = process.env.PAGE_DB_URL ?? '';
  if (!url) throw new Error('PAGE_DB_URL is not set: run.sh could not start the test database');
  sql = connect(url);
  const imp = await makeImport(url);
  expect(imp.code).toBe(0);
  browser = await startCraftBrowser();
}, 120_000);
afterAll(async () => {
  await browser?.close();
  await sql?.end({ timeout: 5 });
}, 60_000);
beforeEach(async () => {
  await seedPageSetup(sql);
});

test('clicking the language switch goes to /fr/craft with the same query, the values kept and the result in French', async () => {
  const v = await browser.visitor();
  try {
    await v.open(`/en/craft?${BAG_QUERY}`);
    const enProfit = await v.profitText();
    await v.clickLangSwitch();
    await v.waitForPath(`/fr/craft?${BAG_QUERY}`);
    expect(await v.itemValue()).toBe('T4_BAG');
    expect(await v.batchesValue()).toBe('10');
    expect(await v.craftCityValue()).toBe('Martlock');
    const api = await evaluateCraftOverHttp(process.env.BASE_URL!, { itemId: 'T4_BAG', batches: 10, craftCity: 'Martlock', server: 'europe' });
    const frText = (await v.profitText()).replace(/\s/g, '');
    const candidates = [api.body.total.profit, api.body.perBatch.profit].map((n: number) => formatted(Math.abs(n), 'fr').replace(/\s/g, ''));
    expect(candidates.some((c: string) => frText.includes(c))).toBe(true);
    expect(digitsOf(await v.profitText())).toBe(digitsOf(enProfit));
  } finally {
    await v.close();
  }
});

test('reloading shows the same inputs and the same craft-profit text', async () => {
  const v = await browser.visitor();
  try {
    await v.open(`/en/craft?${BAG_QUERY}`);
    const before = await v.profitText();
    await v.reload();
    expect(await v.itemValue()).toBe('T4_BAG');
    expect(await v.batchesValue()).toBe('10');
    expect(await v.craftCityValue()).toBe('Martlock');
    expect(await v.profitText()).toBe(before);
  } finally {
    await v.close();
  }
});

test('typing T4_BAG, batches 10, Martlock and submitting gives a short URL and the result', async () => {
  const v = await browser.visitor();
  try {
    await v.open('/en/craft');
    await v.typeItem('T4_BAG');
    await v.setBatches('10');
    await v.pickCraftCity('Martlock');
    await v.submit();
    await v.waitForQuery('item=T4_BAG');
    const path = v.path();
    expect(path).toContain('item=T4_BAG');
    expect(path).toContain('batches=10');
    expect(path).toContain('craftCity=Martlock');
    expect(path).not.toContain('fee=');
    expect(path).not.toContain('focus=');
    expect(await v.resultVisible()).toBe(true);
  } finally {
    await v.close();
  }
});
