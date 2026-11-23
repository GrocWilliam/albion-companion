// Saved builds: immutable rows under a random slug (only inserted, never updated or deleted).
import { inArray } from 'drizzle-orm';
import type { Slot } from '../../calc/buildFields';
import type { Server } from '../../servers';
import type { Db } from '../db';
import { builds, items } from '../db/schema';
import { watchMissing } from '../market/watchlist';
import type { BuildBody, BuildSlots } from './query';

export type BuildItem = {
  tier: number;
  enchantment: number;
  slot: Slot | null;
  twoHanded: boolean;
  values: Record<string, number>;
};

export type Build = { slug: string; name: string; server: Server; createdAt: Date; slots: BuildSlots };

export type CreateBuildCode = 'unknown_item' | 'slot_mismatch' | 'two_handed_conflict';
export type CreateBuildResult = { ok: true; slug: string } | { ok: false; code: CreateBuildCode };

/** The build fields of `ids`, in one query on `items`; unknown ids are absent from the map. */
export async function loadBuildItems(db: Db, ids: string[]): Promise<Map<string, BuildItem>> {
  const unique = [...new Set(ids)];
  const out = new Map<string, BuildItem>();
  if (!unique.length) return out;
  const rows = await db
    .select({ itemId: items.itemId, tier: items.tier, enchantment: items.enchantment, stats: items.stats })
    .from(items)
    .where(inArray(items.itemId, unique));
  for (const r of rows) {
    const s = r.stats ?? {};
    out.set(r.itemId, {
      tier: r.tier,
      enchantment: r.enchantment,
      slot: typeof s.slot === 'string' ? (s.slot as Slot) : null,
      twoHanded: s.twoHanded === true,
      values: s.values && typeof s.values === 'object' ? (s.values as Record<string, number>) : {},
    });
  }
  return out;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const SLUG_LENGTH = 8;
const SLUG_TRIES = 5;

/** 8 characters of [A-Za-z0-9], uniform: bytes ≥ 248 (4 × 62) are rejected. */
export function randomSlug(random: (buf: Uint8Array) => Uint8Array = (b) => crypto.getRandomValues(b)): string {
  const limit = 256 - (256 % ALPHABET.length);
  let slug = '';
  while (slug.length < SLUG_LENGTH) {
    for (const byte of random(new Uint8Array(16))) {
      if (byte < limit) slug += ALPHABET[byte % ALPHABET.length];
      if (slug.length === SLUG_LENGTH) break;
    }
  }
  return slug;
}

/** Checks the items against `items`, then inserts the build under a fresh slug and watches its items. */
export async function createBuild(
  db: Db,
  body: Pick<BuildBody, 'name' | 'slots'>,
  server: Server,
  newSlug: () => string = randomSlug,
): Promise<CreateBuildResult> {
  const entries = Object.entries(body.slots).filter((e): e is [Slot, NonNullable<(typeof e)[1]>] => !!e[1]);
  const ids = entries.map(([, s]) => s.itemId);
  const known = await loadBuildItems(db, ids);
  if (ids.some((id) => !known.has(id))) return { ok: false, code: 'unknown_item' };
  if (entries.some(([slot, s]) => known.get(s.itemId)!.slot !== slot)) return { ok: false, code: 'slot_mismatch' };
  const main = body.slots.mainhand;
  if (main && body.slots.offhand && known.get(main.itemId)!.twoHanded) {
    return { ok: false, code: 'two_handed_conflict' };
  }
  const slots = Object.fromEntries(entries.map(([slot, s]) => [slot, { itemId: s.itemId, quality: s.quality }]));
  for (let i = 0; i < SLUG_TRIES; i++) {
    const slug = newSlug();
    const inserted = await db
      .insert(builds)
      .values({ slug, name: body.name, server, slots })
      .onConflictDoNothing()
      .returning({ slug: builds.slug });
    if (inserted.length) {
      await watchMissing(db, ids);
      return { ok: true, slug };
    }
  }
  throw new Error(`createBuild: no free slug after ${SLUG_TRIES} tries`);
}

const toBuild = (r: typeof builds.$inferSelect): Build => ({
  slug: r.slug,
  name: r.name,
  server: r.server as Server,
  createdAt: r.createdAt,
  slots: r.slots as BuildSlots,
});

export async function getBuild(db: Db, slug: string): Promise<Build | null> {
  const [found] = await getBuilds(db, [slug]);
  return found ?? null;
}

/** The builds of `slugs` in one query, in the order of `slugs` (unknown slugs skipped, duplicates once). */
export async function getBuilds(db: Db, slugs: string[]): Promise<Build[]> {
  const unique = [...new Set(slugs)];
  if (!unique.length) return [];
  const rows = await db.select().from(builds).where(inArray(builds.slug, unique));
  const bySlug = new Map(rows.map((r) => [r.slug, toBuild(r)]));
  return unique.flatMap((s) => bySlug.get(s) ?? []);
}
