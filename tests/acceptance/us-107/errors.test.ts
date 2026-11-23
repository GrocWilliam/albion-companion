// #107: error states. NODB_URL: no database; NOCONST_URL: own database whose game_constants lacks rrr_base.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { Sql } from '../support/db.ts';
import { hasTestId, openRanking, rankingRows, textOf } from '../support/ranking-page.ts';
import { appUrl, openImportedDb } from '../us-105/given.ts';

let sql: Sql;
beforeAll(async () => {
  sql = await openImportedDb('NOCONST_DB_URL');
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});

function expectTranslatedError(page: { status: number; html: string }) {
  expect(page.status).toBe(200);
  expect(hasTestId(page as any, 'craft-error')).toBe(true);
  const text = textOf(page as any, 'craft-error')!;
  expect(text.length).toBeGreaterThan(0);
  expect(text).not.toMatch(/craft_(ranking_)?\w*error|constants_missing|db_error/);
  expect(rankingRows(page).length).toBe(0);
}

test('given an unreachable database, /en/craft/ranking?category=bags is 200 with a translated craft-error', async () => {
  expectTranslatedError(await openRanking(appUrl('NODB_URL'), 'en', 'category=bags'));
});

test('given game_constants without rrr_base, /en/craft/ranking?category=bags is 200 with a translated craft-error', async () => {
  await sql`delete from game_constants where key = 'rrr_base'`;
  expectTranslatedError(await openRanking(appUrl('NOCONST_URL'), 'en', 'category=bags&craftCity=Martlock'));
});
