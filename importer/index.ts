// Dump importer: loads items, recipes, locations and game constants in one transaction.
// CLI: `bun run importer/index.ts [--if-empty]` (or `make import`), reading DUMPS_DIR and DATABASE_URL from the config.
// `--if-empty` skips the import when `items` already has rows (docker/entrypoint.sh seeds the bundled sample once).
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../src/lib/server/db';
import { dataRuns, gameConstants, items, locations, recipes } from '../src/lib/server/db/schema';
import { LOCATIONS } from './locations';
import { parseDumps } from './parse';

export type ImportStats = { items: number; recipes: number; unresolved: number };

const gameConstantSchema = z.object({
  key: z.string().min(1),
  value: z.union([z.number(), z.string().regex(/^-?\d+(\.\d+)?$/)]).transform(String),
  effective_from: z.iso.date(),
  source: z.string().nullable().optional(),
});

const cityBonusesSchema = z.record(z.string().min(1), z.array(z.string().min(1)));

type ConstantRow = { key: string; value: string; effectiveFrom: string; source: string | null };

/** One-line message for a zod failure: first issue's path and message. */
function zodLine(file: string, e: z.ZodError): Error {
  const i = e.issues[0];
  const path = i?.path.join('.');
  return new Error(`${file} is invalid: ${path ? `${path}: ` : ''}${i?.message ?? 'unknown error'}`);
}

/** Zod-checks the parsed contents of game-constants.json and city-bonuses.json; city pairs become `city_bonus:<city>:<category>` rows. */
export function parseConstants(constantsRaw: unknown, bonusesRaw: unknown): ConstantRow[] {
  const c = z.array(gameConstantSchema).safeParse(constantsRaw);
  if (!c.success) throw zodLine('game-constants.json', c.error);
  const b = cityBonusesSchema.safeParse(bonusesRaw);
  if (!b.success) throw zodLine('city-bonuses.json', b.error);
  const constants = c.data;
  const bonuses = b.data;
  const ref = constants.find((x) => x.key === 'rrr_city_bonus');
  if (!ref) throw new Error('game-constants.json has no rrr_city_bonus entry');
  const rows: ConstantRow[] = constants.map((x) => ({
    key: x.key,
    value: x.value,
    effectiveFrom: x.effective_from,
    source: x.source ?? null,
  }));
  for (const [city, categories] of Object.entries(bonuses)) {
    for (const category of new Set(categories)) {
      rows.push({
        key: `city_bonus:${city}:${category}`,
        value: '1',
        effectiveFrom: ref.effective_from,
        source: ref.source ?? null,
      });
    }
  }
  return rows;
}

async function readConstants(dir: string): Promise<ConstantRow[]> {
  return parseConstants(
    await readJson(join(dir, 'game-constants.json')),
    await readJson(join(dir, 'city-bonuses.json')),
  );
}

/** Upserts the game constants and city bonuses on (key, effective_from); runs on every importer run. */
export async function loadConstants(tx: Pick<Db, 'insert'>, dir: string = import.meta.dir): Promise<void> {
  const rows = await readConstants(dir);
  await tx
    .insert(gameConstants)
    .values(rows)
    .onConflictDoUpdate({
      target: [gameConstants.key, gameConstants.effectiveFrom],
      set: { value: sql`excluded.value`, source: sql`excluded.source` },
    });
}

const CHUNK = 1000;
const chunks = <T>(rows: T[]): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += CHUNK) out.push(rows.slice(i, i + CHUNK));
  return out;
};

/** Reads and JSON-parses a dump file; throws an Error whose message names the problem. */
async function readJson(path: string): Promise<unknown> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch {
    throw new Error(`cannot read ${path}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${path} is not valid JSON`);
  }
}

export async function runImport({ dumpsDir, db }: { dumpsDir: string; db: Db }): Promise<ImportStats> {
  const itemsJson = await readJson(join(dumpsDir, 'items.json'));
  const formattedJson = await readJson(join(dumpsDir, 'formatted', 'items.json'));
  await readConstants(import.meta.dir);
  const parsed = parseDumps(itemsJson, formattedJson);

  const itemRows = parsed.items.flatMap((i) => (i.tier === null ? [] : [{ ...i, tier: i.tier }]));
  const known = new Set(itemRows.map((i) => i.itemId));
  const recipeRows = parsed.recipes.filter((r) => known.has(r.itemId));
  const stats: ImportStats = {
    items: itemRows.length,
    recipes: recipeRows.length,
    unresolved: parsed.unresolved.length,
  };

  await db.transaction(async (tx) => {
    for (const part of chunks(itemRows)) {
      await tx
        .insert(items)
        .values(part)
        .onConflictDoUpdate({
          target: items.itemId,
          set: {
            tier: sql`excluded.tier`,
            enchantment: sql`excluded.enchantment`,
            category: sql`excluded.category`,
            subcategory: sql`excluded.subcategory`,
            names: sql`excluded.names`,
            searchNames: sql`excluded.search_names`,
            stats: sql`excluded.stats`,
          },
        });
    }
    for (const part of chunks([...known])) await tx.delete(recipes).where(inArray(recipes.itemId, part));
    for (const part of chunks(recipeRows)) {
      await tx.insert(recipes).values(part.map((r) => ({ ...r, craftTime: String(r.craftTime) })));
    }
    await tx
      .insert(locations)
      .values(LOCATIONS)
      .onConflictDoUpdate({
        target: locations.locationId,
        set: { names: sql`excluded.names`, isCraftingCity: sql`excluded.is_crafting_city` },
      });
    await loadConstants(tx);
    await tx.insert(dataRuns).values({ kind: 'import', finishedAt: new Date(), stats });
  });

  for (const id of parsed.unresolved) console.error(`unresolved resource id: ${id}`);
  return stats;
}

/** Whether the `items` table holds at least one row. */
export async function hasItems(db: Db): Promise<boolean> {
  const rows = await db.select({ id: items.itemId }).from(items).limit(1);
  return rows.length > 0;
}

if (import.meta.main) {
  const ifEmpty = process.argv.slice(2).includes('--if-empty');
  const { config } = await import('../src/lib/server/config');
  const { createDb } = await import('../src/lib/server/db');
  const db = createDb(config.DATABASE_URL);
  let code = 0;
  try {
    if (ifEmpty && (await hasItems(db))) {
      await loadConstants(db);
      console.log('items already imported: import skipped');
    } else {
      const stats = await runImport({ dumpsDir: config.DUMPS_DIR, db });
      console.log(`imported ${stats.items} items, ${stats.recipes} recipes, ${stats.unresolved} unresolved`);
    }
  } catch (e) {
    console.error(`import failed: ${(e instanceof Error ? e.message : String(e)).split('\n')[0]}`);
    code = 1;
  } finally {
    await (db as unknown as { $client: { end: (o?: object) => Promise<void> } }).$client.end({ timeout: 5 });
  }
  process.exit(code);
}
