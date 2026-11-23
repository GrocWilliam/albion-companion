import { afterAll, beforeAll, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { startTestDb, type TestDb } from '../../../../scripts/test-db';
import { LOCATIONS } from '../../../../importer/locations';
import { createDb, type Db } from '../db';
import { builds, items, locations, watchlist } from '../db/schema';
import { createBuild, getBuild, getBuilds, loadBuildItems, randomSlug } from './builds';
import { buildBodySchema, slugSchema } from './query';

let testDb: TestDb;
let db: Db;

const item = (itemId: string, stats: Record<string, unknown>) => ({
  itemId,
  tier: 4,
  enchantment: 1,
  names: { en: itemId, fr: null },
  searchNames: { en: itemId, fr: itemId },
  stats,
});

beforeAll(async () => {
  testDb = await startTestDb();
  db = createDb(testDb.url);
  await db.insert(locations).values(LOCATIONS).onConflictDoNothing();
  await db
    .insert(items)
    .values([
      item('SWORD', { slot: 'mainhand', twoHanded: false, values: { physicalattackdamagebonus: 2 } }),
      item('CLAYMORE', { slot: 'mainhand', twoHanded: true, values: {} }),
      item('SHIELD', { slot: 'offhand', twoHanded: false, values: {} }),
      item('HOOD', { slot: 'head', twoHanded: false, values: { physicalarmor: 10 } }),
      item('ORE', {}),
    ]);
});
afterAll(async () => {
  await db?.$client.end({ timeout: 5 });
  await testDb?.stop();
}, 60_000);

const body = (slots: Record<string, unknown>, name = 'Duelist') =>
  buildBodySchema.parse({ name, server: 'west', slots });

test('slugSchema and randomSlug: 8 characters [A-Za-z0-9]', () => {
  for (let i = 0; i < 50; i++) expect(slugSchema.safeParse(randomSlug()).success).toBe(true);
  expect(slugSchema.safeParse('abc').success).toBe(false);
  expect(slugSchema.safeParse('abcdefg!').success).toBe(false);
  // Rejection sampling: bytes ≥ 248 are skipped.
  let call = 0;
  const fake = (b: Uint8Array) => b.fill(call++ === 0 ? 255 : 61);
  expect(randomSlug(fake)).toBe('99999999');
});

test('buildBodySchema trims the name and rejects bad bodies', () => {
  expect(body({ head: { itemId: 'HOOD', quality: 1 } }, '  Tank ').name).toBe('Tank');
  const bad = [
    { name: '', server: 'europe', slots: { head: { itemId: 'HOOD', quality: 1 } } },
    { name: 'x'.repeat(61), server: 'europe', slots: { head: { itemId: 'HOOD', quality: 1 } } },
    { name: 'x', server: 'mars', slots: { head: { itemId: 'HOOD', quality: 1 } } },
    { name: 'x', server: 'europe', slots: {} },
    { name: 'x', server: 'europe', slots: { hat: { itemId: 'HOOD', quality: 1 } } },
    { name: 'x', server: 'europe', slots: { head: { itemId: 'HOOD', quality: 6 } } },
    { name: 'x', server: 'europe', slots: { head: { itemId: '', quality: 1 } } },
    { name: 'x', server: 'europe', slots: { head: { itemId: 'HOOD', quality: 1 } }, extra: 1 },
  ];
  for (const b of bad) expect(buildBodySchema.safeParse(b).success).toBe(false);
});

test('loadBuildItems reads slot, twoHanded and values', async () => {
  const m = await loadBuildItems(db, ['SWORD', 'CLAYMORE', 'ORE', 'NOPE']);
  expect(m.get('SWORD')).toEqual({
    tier: 4,
    enchantment: 1,
    slot: 'mainhand',
    twoHanded: false,
    values: { physicalattackdamagebonus: 2 },
  });
  expect(m.get('CLAYMORE')?.twoHanded).toBe(true);
  expect(m.get('ORE')).toEqual({ tier: 4, enchantment: 1, slot: null, twoHanded: false, values: {} });
  expect(m.has('NOPE')).toBe(false);
});

test('createBuild validates in order: unknown_item, slot_mismatch, two_handed_conflict', async () => {
  const c = (slots: Record<string, unknown>) => createBuild(db, body(slots), 'west');
  expect(await c({ mainhand: { itemId: 'NOPE', quality: 1 }, armor: { itemId: 'HOOD', quality: 1 } })).toEqual({
    ok: false,
    code: 'unknown_item',
  });
  expect(await c({ armor: { itemId: 'HOOD', quality: 1 }, mainhand: { itemId: 'CLAYMORE', quality: 1 } })).toEqual({
    ok: false,
    code: 'slot_mismatch',
  });
  expect(await c({ mainhand: { itemId: 'CLAYMORE', quality: 1 }, offhand: { itemId: 'SHIELD', quality: 1 } })).toEqual({
    ok: false,
    code: 'two_handed_conflict',
  });
  expect((await c({ mainhand: { itemId: 'SWORD', quality: 1 }, offhand: { itemId: 'SHIELD', quality: 1 } })).ok).toBe(
    true,
  );
});

test('createBuild saves, getBuild reads it back, and its items get watched without changing priorities', async () => {
  await db.delete(watchlist);
  await db.insert(watchlist).values({ itemId: 'SWORD', locationId: LOCATIONS[0].locationId, priority: 'high' });
  const slots = { mainhand: { itemId: 'SWORD', quality: 2 }, head: { itemId: 'HOOD', quality: 5 } };
  const r = await createBuild(db, body(slots), 'west');
  if (!r.ok) throw new Error(r.code);
  const b = await getBuild(db, r.slug);
  expect(b).toMatchObject({ slug: r.slug, name: 'Duelist', server: 'west', slots });
  expect(b?.createdAt).toBeInstanceOf(Date);
  expect(await getBuild(db, 'Zz9Zz9Zz')).toBeNull();
  const rows = await db.select().from(watchlist);
  expect(rows.filter((w) => w.itemId === 'HOOD').every((w) => w.priority === 'normal')).toBe(true);
  expect(rows.filter((w) => w.itemId === 'HOOD')).toHaveLength(LOCATIONS.length);
  const sword = rows.filter((w) => w.itemId === 'SWORD');
  expect(sword).toHaveLength(LOCATIONS.length);
  expect(sword.find((w) => w.locationId === LOCATIONS[0].locationId)?.priority).toBe('high');
});

test('createBuild retries on a taken slug and throws after 5 tries', async () => {
  const slots = { head: { itemId: 'HOOD', quality: 1 } };
  const first = await createBuild(db, body(slots), 'east', () => 'AAAAAAAA');
  expect(first).toEqual({ ok: true, slug: 'AAAAAAAA' });
  const seq = ['AAAAAAAA', 'AAAAAAAA', 'BBBBBBBB'];
  expect(await createBuild(db, body(slots), 'east', () => seq.shift()!)).toEqual({ ok: true, slug: 'BBBBBBBB' });
  let tries = 0;
  await expect(
    createBuild(db, body(slots), 'east', () => {
      tries++;
      return 'AAAAAAAA';
    }),
  ).rejects.toThrow();
  expect(tries).toBe(5);
  const [row] = await db.select().from(builds).where(eq(builds.slug, 'AAAAAAAA'));
  expect(row.server).toBe('east');
});

test('getBuilds returns the known builds in the order of the slugs', async () => {
  const got = await getBuilds(db, ['BBBBBBBB', 'NOPENOPE', 'AAAAAAAA', 'BBBBBBBB']);
  expect(got.map((b) => b.slug)).toEqual(['BBBBBBBB', 'AAAAAAAA']);
  expect(await getBuilds(db, [])).toEqual([]);
});
