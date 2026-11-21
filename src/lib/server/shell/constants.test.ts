import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { startTestDb, type TestDb } from '../../../../scripts/test-db';
import { createDb, type Db } from '../db';
import { gameConstants } from '../db/schema';
import { getConstantsVersion } from './constants';

let testDb: TestDb;
let db: Db;

beforeAll(async () => {
  testDb = await startTestDb();
  db = createDb(testDb.url);
}, 60_000);
afterAll(async () => {
  await db?.$client.end({ timeout: 5 });
  await testDb?.stop();
});
beforeEach(async () => {
  await db.delete(gameConstants);
});

const addRow = (effectiveFrom: string, key = 'unit_constant') =>
  db.insert(gameConstants).values({ key, value: '1', effectiveFrom, source: 'unit' });

test('is null when game_constants is empty', async () => {
  expect(await getConstantsVersion(db)).toBeNull();
});

test('is the single row date as YYYY-MM-DD', async () => {
  await addRow('2026-03-07');
  expect(await getConstantsVersion(db)).toBe('2026-03-07');
});

test('is the most recent effective_from, whatever the insertion order', async () => {
  await addRow('2026-06-01');
  await addRow('2026-01-15');
  await addRow('2025-12-31', 'other_constant');
  expect(await getConstantsVersion(db)).toBe('2026-06-01');
});
