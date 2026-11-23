// #103: getGameConstants moved to shell/constants.ts, crafting/constants.ts re-exports it.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { gameConstantsFrom } from '../support/gaps.ts';
import { makeImport } from '../support/importer.ts';

const url = process.env.MOVE_DB_URL ?? '';
let sql: Sql;
beforeAll(async () => {
  if (!url) throw new Error('MOVE_DB_URL is not set');
  sql = connect(url);
  expect((await makeImport(url)).code).toBe(0);
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});

test('both module paths give the same getGameConstants result for the fixture data', async () => {
  const day = new Date().toISOString().slice(0, 10);
  const a = await gameConstantsFrom('src/lib/server/shell/constants.ts', url, day);
  const b = await gameConstantsFrom('src/lib/server/crafting/constants.ts', url, day);
  expect(a).toEqual(b);
  expect(JSON.stringify(a)).toContain('market_tax_standard');
});
