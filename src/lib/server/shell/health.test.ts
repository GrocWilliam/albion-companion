import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { startTestDb, freePort, type TestDb } from '../../../../scripts/test-db';
import { createDb } from '../db';
import { dataRuns } from '../db/schema';
import { getFreshness, pingDb } from './health';

describe('pingDb with stub clients', () => {
  test('is true when the query resolves', async () => {
    expect(await pingDb({ execute: async () => [] })).toBe(true);
  });

  test('is false when the query rejects', async () => {
    expect(await pingDb({ execute: async () => Promise.reject(new Error('ECONNREFUSED')) })).toBe(false);
  });

  test('is false when the query hangs past the timeout', async () => {
    expect(await pingDb({ execute: () => new Promise(() => {}) }, 50)).toBe(false);
  });
});

describe('pingDb with real databases', () => {
  let testDb: TestDb;
  beforeAll(async () => {
    testDb = await startTestDb();
  }, 60_000);
  afterAll(() => testDb?.stop());

  test('is true for a running test database', async () => {
    const db = createDb(testDb.url);
    expect(await pingDb(db)).toBe(true);
    await db.$client.end({ timeout: 5 });
  });

  test('is false for a port where nothing listens', async () => {
    const db = createDb(`postgres://postgres@localhost:${await freePort()}/postgres`);
    expect(await pingDb(db)).toBe(false);
    await db.$client.end({ timeout: 1 });
  });
});

describe('getFreshness with a real database', () => {
  let testDb: TestDb;
  let db: ReturnType<typeof createDb>;
  beforeAll(async () => {
    testDb = await startTestDb();
    db = createDb(testDb.url);
  }, 60_000);
  afterAll(async () => {
    await db?.$client.end({ timeout: 5 });
    await testDb?.stop();
  });
  beforeEach(async () => {
    await db.delete(dataRuns);
  });

  const run = (kind: 'import' | 'collector', finishedAt: Date) =>
    db.insert(dataRuns).values({ kind, finishedAt, stats: {} });

  test('is null for lastImportAt on an empty database, with the configured staleAfterHours', async () => {
    expect(await getFreshness(db)).toEqual({ lastImportAt: null, lastCollectorPassAt: null, staleAfterHours: 6 });
  });

  test('is the latest import finished_at as ISO 8601', async () => {
    await run('import', new Date('2026-01-01T10:00:00Z'));
    await run('import', new Date('2026-01-02T10:00:00.250Z'));
    await run('import', new Date('2026-01-01T12:00:00Z'));
    expect((await getFreshness(db)).lastImportAt).toBe('2026-01-02T10:00:00.250Z');
  });

  test('ignores collector runs, even newer ones', async () => {
    await run('import', new Date('2026-01-01T10:00:00Z'));
    await run('collector', new Date('2026-01-05T10:00:00Z'));
    expect((await getFreshness(db)).lastImportAt).toBe('2026-01-01T10:00:00.000Z');
  });

  test('is null when only collector runs exist', async () => {
    await run('collector', new Date('2026-01-05T10:00:00Z'));
    expect((await getFreshness(db)).lastImportAt).toBeNull();
  });
});
