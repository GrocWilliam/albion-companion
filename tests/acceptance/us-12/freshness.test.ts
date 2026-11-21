// #12 criteria on GET /api/health of the built app. run.sh starts two instances with the shared shell helpers
// (tests/acceptance/support/stack.sh), both on the test db: APP_URL with the default settings, and STALE_APP_URL
// started with STALE_AFTER_HOURS=3. The collector is not part of this story: its runs are recorded as rows only.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { getApiHealth, recordCollectorRun } from '../support/freshness.ts';
import { dataRuns, emptyDb, makeImport } from '../support/importer.ts';

const url = process.env.DATABASE_URL ?? '';
const appUrl = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set: the app did not start (see run.sh output)`);
  return value;
};

const FIVE_MINUTES = 5 * 60_000;
const ONE_HOUR = 60 * 60_000;
// ISO 8601 date and time, with optional fraction and a Z or +hh:mm / -hh:mm offset.
const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

let sql: Sql;

beforeAll(() => {
  if (!url) throw new Error('DATABASE_URL is not set: run.sh could not start the test database');
  sql = connect(url);
});
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});
beforeEach(async () => {
  await emptyDb(sql);
});

describe('given a migrated empty db, when GET /api/health', () => {
  test('it answers 200 with lastImportAt null, lastCollectorPassAt null and staleAfterHours 6', async () => {
    const res = await getApiHealth(appUrl('APP_URL'));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ lastImportAt: null, lastCollectorPassAt: null, staleAfterHours: 6 });
  });
});

describe('given make import has run on the fixture', () => {
  beforeEach(async () => {
    expect((await makeImport(url)).code).toBe(0);
  }, 120_000);

  test('lastImportAt is an ISO 8601 timestamp within 5 minutes of now, and lastCollectorPassAt is null', async () => {
    const res = await getApiHealth(appUrl('APP_URL'));
    expect(res.status).toBe(200);
    const lastImportAt = res.body?.lastImportAt;
    expect(typeof lastImportAt).toBe('string');
    expect(lastImportAt).toMatch(ISO_8601);
    expect(Number.isNaN(Date.parse(lastImportAt))).toBe(false);
    expect(Math.abs(Date.now() - Date.parse(lastImportAt))).toBeLessThanOrEqual(FIVE_MINUTES);
    expect(res.body?.lastCollectorPassAt).toBeNull();
  });
});

describe('given two imports', () => {
  test("lastImportAt equals the second import's finished_at", async () => {
    expect((await makeImport(url)).code).toBe(0);
    expect((await makeImport(url)).code).toBe(0);

    const runs = await dataRuns(sql);
    expect(runs.map((r) => r.kind)).toEqual(['import', 'import']);
    const first = (runs[0].finished_at as Date).getTime();
    const second = (runs[1].finished_at as Date).getTime();
    expect(second).toBeGreaterThan(first); // the two imports are told apart by their timestamps

    const res = await getApiHealth(appUrl('APP_URL'));
    expect(res.status).toBe(200);
    expect(Date.parse(res.body?.lastImportAt)).toBe(second);
  }, 180_000);
});

describe('given an import and a collector run newer than it', () => {
  test("lastImportAt still equals the import's finished_at", async () => {
    expect((await makeImport(url)).code).toBe(0);
    const importedAt = (await dataRuns(sql))[0].finished_at as Date;
    await recordCollectorRun(sql, new Date(importedAt.getTime() + ONE_HOUR));

    const res = await getApiHealth(appUrl('APP_URL'));
    expect(res.status).toBe(200);
    expect(Date.parse(res.body?.lastImportAt)).toBe(importedAt.getTime());
  }, 120_000);

  test('a collector run with no import before it leaves lastImportAt null', async () => {
    await recordCollectorRun(sql, new Date());

    const res = await getApiHealth(appUrl('APP_URL'));
    expect(res.status).toBe(200);
    expect(res.body?.lastImportAt).toBeNull();
  });
});

describe('given the app started with STALE_AFTER_HOURS=3', () => {
  test('GET /api/health answers staleAfterHours 3', async () => {
    const res = await getApiHealth(appUrl('STALE_APP_URL'));
    expect(res.status).toBe(200);
    expect(res.body?.staleAfterHours).toBe(3);
  });
});
