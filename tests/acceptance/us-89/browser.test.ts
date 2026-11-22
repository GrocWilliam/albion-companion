// #89 (browser): clicking a craft-tree-toggle updates the URL, the tree and the profit.
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { evaluateCraftOverHttp } from '../support/craft-api.ts';
import { BAG_QUERY, displayName, formatted, leatherResourceIds, seedTreeSetup, startCraftBrowser } from '../support/craft-page.ts';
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
  await sql`delete from recipes where item_id = 'T4_CLOTH'`;
  await seedTreeSetup(sql);
});

test('clicking the T4_LEATHER toggle puts craft=T4_LEATHER in the URL, shows its resources and the craft-mode profit', async () => {
  const v = await browser.visitor();
  try {
    await v.open(`/en/craft?${BAG_QUERY}`);
    const names: string[] = [];
    for (const id of await leatherResourceIds(sql)) names.push(await displayName(sql, id, 'en'));
    const before = await v.treeText();
    const profitBefore = await v.profitText();
    for (const n of names) expect(before).not.toContain(n);

    await v.clickToggleWithCraft('T4_LEATHER');
    await v.waitForQuery('craft=T4_LEATHER');
    expect(v.path()).toContain('craft=T4_LEATHER');
    const api = await evaluateCraftOverHttp(process.env.BASE_URL!, {
      itemId: 'T4_BAG',
      batches: 10,
      craftCity: 'Martlock',
      server: 'europe',
      choices: { T4_LEATHER: 'craft' },
    });
    const expected = [api.body.total.profit, api.body.perBatch.profit].map((n: number) =>
      ((n < 0 ? '-' : '+') + formatted(Math.abs(n), 'en')).replace(/\s/g, ''),
    );
    const poll = async () => {
      for (let i = 0; i < 50; i++) {
        const t = await v.treeText();
        if (names.every((n) => t.includes(n))) return t;
        await new Promise((r) => setTimeout(r, 100));
      }
      return v.treeText();
    };
    const after = await poll();
    for (const n of names) expect(after).toContain(n);
    const profit = (await v.profitText()).replace(/\s/g, '');
    expect(expected.some((e: string) => profit.includes(e))).toBe(true);
    expect(await v.profitText()).not.toBe(profitBefore);
  } finally {
    await v.close();
  }
});
