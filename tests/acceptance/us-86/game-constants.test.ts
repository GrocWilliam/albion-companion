// #86: getGameConstants(db, onDate) of src/lib/server/crafting/constants.ts, on a migrated database (CONST_DB_URL)
// whose game_constants rows each test sets itself.
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { addConstant, clearConstants, gameConstantsOn } from '../support/craft-api.ts';
import { connect, type Sql } from '../support/db.ts';

const url = process.env.CONST_DB_URL ?? '';
let sql: Sql;
beforeAll(() => {
  if (!url) throw new Error('CONST_DB_URL is not set: run.sh could not start the test database');
  sql = connect(url);
});
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});
beforeEach(async () => {
  await clearConstants(sql);
});

test('rrr_base effective 2026-01-01 (0.15) and 2026-07-01 (0.2): on 2026-06-01 it is 0.15 from 2026-01-01', async () => {
  await addConstant(sql, 'rrr_base', 0.15, '2026-01-01');
  await addConstant(sql, 'rrr_base', 0.2, '2026-07-01');
  const r = await gameConstantsOn(url, '2026-06-01');
  expect(r.constants.rrr_base).toEqual({ value: 0.15, effectiveFrom: '2026-01-01' });
});

test('a row effective on the date itself applies (effective_from <= onDate)', async () => {
  await addConstant(sql, 'rrr_base', 0.15, '2026-01-01');
  await addConstant(sql, 'rrr_base', 0.2, '2026-06-01');
  const r = await gameConstantsOn(url, '2026-06-01');
  expect(r.constants.rrr_base).toEqual({ value: 0.2, effectiveFrom: '2026-06-01' });
});

test('city_bonus:Martlock:bags from 2026-01-01 and city_bonus:Lymhurst:bags from 2026-03-01: cityBonuses is exactly the Lymhurst one', async () => {
  await addConstant(sql, 'city_bonus:Martlock:bags', 1, '2026-01-01');
  await addConstant(sql, 'city_bonus:Lymhurst:bags', 1, '2026-03-01');
  const r = await gameConstantsOn(url, '2026-06-01');
  expect(r.cityBonuses).toEqual(['city_bonus:Lymhurst:bags']);
});
