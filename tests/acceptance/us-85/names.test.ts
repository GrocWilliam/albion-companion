// #85 criteria 5-7: getItemNames(db, ids, lang) on the imported fixture. Called as a function on the test database.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { emptyDb, makeImport } from '../support/importer.ts';
import { deleteItem, getItemNamesOf, insertItemWithoutFrench, storedNames } from '../support/catalog.ts';

const url = process.env.DATABASE_URL ?? '';
let sql: Sql;

beforeAll(async () => {
  if (!url) throw new Error('DATABASE_URL is not set');
  sql = connect(url);
  await emptyDb(sql);
  const r = await makeImport(url);
  if (r.code !== 0) throw new Error('import failed: ' + r.stderr);
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
}, 60_000);

describe('getItemNames', () => {
  test("given ['T4_BAG', 'NOPE'] and en, then it returns T4_BAG's English name and no NOPE key", async () => {
    const bag = await storedNames(sql, 'T4_BAG');
    expect(bag?.en).toBeTruthy();
    const names = await getItemNamesOf(url, ['T4_BAG', 'NOPE'], 'en');
    expect(names).toEqual({ T4_BAG: bag!.en });
  });

  test("given ['T4_BAG', 'NOPE'] and fr, then it returns T4_BAG's French name", async () => {
    const frName = (await storedNames(sql, 'T4_BAG'))?.fr ?? '';
    expect(frName).not.toBe('');
    const names = await getItemNamesOf(url, ['T4_BAG', 'NOPE'], 'fr');
    expect(names).toEqual({ T4_BAG: frName });
  });

  test('given an item with a null French name and fr, then it returns the English name', async () => {
    const id = 'T4_ZZ_NOFR_85';
    const english = 'Zzqx Fallback Thing';
    await insertItemWithoutFrench(sql, id, english);
    try {
      const names = await getItemNamesOf(url, [id], 'fr');
      expect(names).toEqual({ [id]: english });
    } finally {
      await deleteItem(sql, id);
    }
  });

  test('given an empty list, then it returns an empty object', async () => {
    expect(await getItemNamesOf(url, [], 'en')).toEqual({});
  });
});
