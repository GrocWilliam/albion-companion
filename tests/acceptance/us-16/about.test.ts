// #16 criteria over HTTP and on the function: GET /<lang>/about answers 200, and getConstantsVersion(db) on the database.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { openPage } from '../support/app.ts';
import { clearGameConstants, addGameConstant, constantsVersionOf } from '../support/constants.ts';
import { connect, type Sql } from '../support/db.ts';

const url = process.env.DATABASE_URL ?? '';
let sql: Sql;

beforeAll(() => {
  if (!url) throw new Error('DATABASE_URL is not set');
  sql = connect(url);
});
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});
beforeEach(async () => {
  await clearGameConstants(sql);
});

describe('constants version', () => {
  test('given game_constants rows effective 2026-06-01 and 2026-01-15, getConstantsVersion returns 2026-06-01', async () => {
    // The older row goes in last, so the answer is the most recent date, not the last row written.
    await addGameConstant(sql, '2026-06-01');
    await addGameConstant(sql, '2026-01-15');
    expect(await constantsVersionOf(url)).toBe('2026-06-01');
  });

  test('given an empty game_constants, getConstantsVersion returns null', async () => {
    expect(await constantsVersionOf(url)).toBeNull();
  });
});

describe('About page status', () => {
  test('given an empty game_constants, when GET /en/about, then 200', async () => {
    expect((await openPage('/en/about')).status).toBe(200);
  });

  test('given an empty game_constants, when GET /fr/about, then 200', async () => {
    expect((await openPage('/fr/about')).status).toBe(200);
  });
});
