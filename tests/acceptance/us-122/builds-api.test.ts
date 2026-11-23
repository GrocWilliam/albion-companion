// #122: save a build with POST /api/builds and read it back with GET /api/builds/<slug>.
// Runs against BUILDS_URL (fewer than 30 POSTs, all from client 127.0.0.1) on the imported fixture.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { makeImport } from '../support/importer.ts';
import { openBuild, saveBuild, sendToBuild } from '../support/builds-api.ts';
import { clearWatchlist, seedWatched, watchlistRows } from '../support/watchlist.ts';

const url = process.env.DATABASE_URL ?? '';
let sql: Sql;
const app = () => {
  const base = process.env.BUILDS_URL;
  if (!base) throw new Error('BUILDS_URL is not set: the app did not start (see run.sh output)');
  return base;
};

const SLOTS = {
  mainhand: { itemId: 'T4_MAIN_SWORD', quality: 2 },
  head: { itemId: 'T4_HEAD_LEATHER_SET1', quality: 1 },
};
const DUELIST = { name: 'Duelist', server: 'europe', slots: SLOTS };
const SLUG = /^[A-Za-z0-9]{8}$/;

const expectError = (reply: { status: number; body: any }, status: number, code: string) => {
  expect(reply.status).toBe(status);
  expect(reply.body?.code).toBe(code);
  expect(typeof reply.body?.message).toBe('string');
};

beforeAll(async () => {
  if (!url) throw new Error('DATABASE_URL is not set: run.sh could not start the test database');
  sql = connect(url);
  const r = await makeImport(url);
  if (r.code !== 0) throw new Error('import failed: ' + r.stderr);
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});

describe('save the Duelist build and read it back', () => {
  let slug = '';
  test('the response is 201 {slug}, with the slug matching ^[A-Za-z0-9]{8}$', async () => {
    const r = await saveBuild(app(), DUELIST);
    expect(r.status).toBe(201);
    expect(r.body?.slug).toMatch(SLUG);
    slug = r.body.slug;
  });
  test('GET /api/builds/<slug> returns 200 with the name, server, an ISO createdAt and the posted slots', async () => {
    expect(slug).toMatch(SLUG);
    const r = await openBuild(app(), slug);
    expect(r.status).toBe(200);
    expect(r.body.slug).toBe(slug);
    expect(r.body.name).toBe('Duelist');
    expect(r.body.server).toBe('europe');
    expect(r.body.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/);
    expect(Number.isNaN(Date.parse(r.body.createdAt))).toBe(false);
    expect(Math.abs(Date.parse(r.body.createdAt) - Date.now())).toBeLessThan(10 * 60_000);
    expect(r.body.slots).toEqual(SLOTS);
  });
  test('a saved build cannot be edited or deleted (no PUT/PATCH/DELETE)', async () => {
    expect(slug).toMatch(SLUG);
    for (const method of ['PUT', 'PATCH', 'DELETE']) {
      const r = await sendToBuild(app(), method, slug, { ...DUELIST, name: 'Changed' });
      expect(r.status, method).toBeGreaterThanOrEqual(400);
    }
    const after = await openBuild(app(), slug);
    expect(after.status).toBe(200);
    expect(after.body.name).toBe('Duelist');
    expect(after.body.slots).toEqual(SLOTS);
  });
});

test('the same body posted twice gives two different slugs', async () => {
  const a = await saveBuild(app(), DUELIST);
  const b = await saveBuild(app(), DUELIST);
  expect(a.status).toBe(201);
  expect(b.status).toBe(201);
  expect(a.body.slug).toMatch(SLUG);
  expect(b.body.slug).toMatch(SLUG);
  expect(a.body.slug).not.toBe(b.body.slug);
});

test("name '  Duelist  ' is saved as 'Duelist'", async () => {
  const r = await saveBuild(app(), { ...DUELIST, name: '  Duelist  ' });
  expect(r.status).toBe(201);
  expect((await openBuild(app(), r.body.slug)).body.name).toBe('Duelist');
});

test('a name of exactly 60 characters is accepted (boundary)', async () => {
  const name = 'N'.repeat(60);
  const r = await saveBuild(app(), { ...DUELIST, name });
  expect(r.status).toBe(201);
  expect((await openBuild(app(), r.body.slug)).body.name).toBe(name);
});

describe('invalid bodies are 400 invalid_body', () => {
  const cases: [string, unknown][] = [
    ['a name of 61 characters', { ...DUELIST, name: 'N'.repeat(61) }],
    ['an empty name', { ...DUELIST, name: '' }],
    ["server 'mars'", { ...DUELIST, server: 'mars' }],
    ['slots {}', { ...DUELIST, slots: {} }],
    ['a slot hat', { ...DUELIST, slots: { ...SLOTS, hat: { itemId: 'T4_HEAD_LEATHER_SET1', quality: 1 } } }],
    ['quality 0', { ...DUELIST, slots: { mainhand: { itemId: 'T4_MAIN_SWORD', quality: 0 } } }],
    ['quality 6', { ...DUELIST, slots: { mainhand: { itemId: 'T4_MAIN_SWORD', quality: 6 } } }],
    ['an extra top-level key', { ...DUELIST, extra: true }],
    ['a non-JSON body', '{"name": "Duelist",'],
  ];
  for (const [label, body] of cases) {
    test(label, async () => {
      expectError(await saveBuild(app(), body), 400, 'invalid_body');
    });
  }
});

test("slots.mainhand.itemId = 'T9_NOPE' is 400 unknown_item", async () => {
  const r = await saveBuild(app(), { ...DUELIST, slots: { ...SLOTS, mainhand: { itemId: 'T9_NOPE', quality: 2 } } });
  expectError(r, 400, 'unknown_item');
});

test('T4_HEAD_LEATHER_SET1 in the armor slot is 400 slot_mismatch', async () => {
  const r = await saveBuild(app(), { ...DUELIST, slots: { armor: { itemId: 'T4_HEAD_LEATHER_SET1', quality: 1 } } });
  expectError(r, 400, 'slot_mismatch');
});

test('T4_2H_CLAYMORE in main hand with T4_OFF_SHIELD in off hand is 400 two_handed_conflict', async () => {
  const r = await saveBuild(app(), {
    ...DUELIST,
    slots: { mainhand: { itemId: 'T4_2H_CLAYMORE', quality: 1 }, offhand: { itemId: 'T4_OFF_SHIELD', quality: 1 } },
  });
  expectError(r, 400, 'two_handed_conflict');
});

test('T4_2H_CLAYMORE alone is 201', async () => {
  const r = await saveBuild(app(), { ...DUELIST, slots: { mainhand: { itemId: 'T4_2H_CLAYMORE', quality: 5 } } });
  expect(r.status).toBe(201);
  expect(r.body?.slug).toMatch(SLUG);
});

test('a saved build whose items were not watched: each item id has watchlist rows with priority normal', async () => {
  await clearWatchlist(sql);
  const r = await saveBuild(app(), DUELIST);
  expect(r.status).toBe(201);
  for (const id of ['T4_MAIN_SWORD', 'T4_HEAD_LEATHER_SET1']) {
    const rows = await watchlistRows(sql, id);
    expect(rows.length, id).toBeGreaterThan(0);
    for (const row of rows) expect(row.priority, `${id} ${row.locationId}`).toBe('normal');
  }
});

test('an item already watched with priority high stays high when a build with it is saved', async () => {
  await clearWatchlist(sql);
  await seedWatched(sql, 'T4_MAIN_SWORD', 'high');
  const before = await watchlistRows(sql, 'T4_MAIN_SWORD');
  expect(before.length).toBeGreaterThan(0);
  const r = await saveBuild(app(), DUELIST);
  expect(r.status).toBe(201);
  const after = await watchlistRows(sql, 'T4_MAIN_SWORD');
  expect(after.length).toBe(before.length);
  for (const row of after) expect(row.priority, row.locationId).toBe('high');
});

describe('unknown or malformed slugs are 404 build_not_found', () => {
  test('GET /api/builds/Zz9Zz9Zz (unknown)', async () => {
    expectError(await openBuild(app(), 'Zz9Zz9Zz'), 404, 'build_not_found');
  });
  test('GET /api/builds/abc (malformed)', async () => {
    expectError(await openBuild(app(), 'abc'), 404, 'build_not_found');
  });
});
