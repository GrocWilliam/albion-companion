// Rebuilds the trimmed dump fixture tests/fixtures/dumps/ from a local copy of ao-bin-dumps.
// Never downloads anything: pass the paths of a checkout's items.json and formatted/items.json.
//   bun scripts/build-dump-fixture.ts <items.json> <formatted/items.json> [outDir=tests/fixtures/dumps]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

type Keep = { requirements: boolean; enchantments: number[] };

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** Fixture content: dump name → what it keeps. Everything else is dropped. */
const KEEP = new Map<string, Keep>();
const keep = (names: string[], k: Keep) => names.forEach((n) => KEEP.set(n, k));
const tiers = (from: number, to: number, suffix: string) => range(from, to).map((t) => `T${t}_${suffix}`);

keep(tiers(4, 8, 'BAG'), { requirements: true, enchantments: [] });
keep(tiers(4, 6, 'ARMOR_LEATHER_SET1'), { requirements: true, enchantments: [1, 2, 3] });
keep(tiers(4, 6, 'MAIN_SWORD'), { requirements: true, enchantments: [1, 2, 3] });
keep([...tiers(4, 6, '2H_CLAYMORE'), ...tiers(4, 6, 'OFF_SHIELD'), ...tiers(4, 6, 'HEAD_LEATHER_SET1')], {
  requirements: true,
  enchantments: [1, 2, 3],
});
keep([...tiers(4, 6, 'SHOES_LEATHER_SET1'), ...tiers(4, 6, 'CAPE')], { requirements: true, enchantments: [1, 2, 3] });
// Mounts, food and potions drop their recipes (resources are not in the fixture).
keep(
  [
    'T4_MOUNT_HORSE',
    'T5_MOUNT_ARMORED_HORSE',
    'T6_MOUNT_ARMORED_HORSE',
    'T4_MEAL_SANDWICH',
    'T6_MEAL_SANDWICH',
    'T5_MEAL_OMELETTE',
  ],
  { requirements: false, enchantments: [] },
);
keep(['T4_POTION_HEAL', 'T6_POTION_HEAL', 'T4_POTION_ENERGY'], { requirements: false, enchantments: [] });
// Refined leather keeps its refining recipes (two variants, one with a faction token) to exercise variants.
keep(tiers(4, 8, 'LEATHER'), { requirements: true, enchantments: [] });
keep(['T3_LEATHER', 'T1_FACTION_STEPPE_TOKEN_1', ...tiers(4, 8, 'HIDE'), ...tiers(4, 8, 'CLOTH')], {
  requirements: false,
  enchantments: [],
});
keep(tiers(4, 6, 'METALBAR'), { requirements: false, enchantments: [] });
for (const level of [1, 2, 3]) {
  keep([...tiers(4, 6, `METALBAR_LEVEL${level}`), ...tiers(4, 6, `LEATHER_LEVEL${level}`)], {
    requirements: false,
    enchantments: [],
  });
}

type Obj = Record<string, unknown>;

function trimItem(item: Obj, k: Keep): Obj {
  const out: Obj = {};
  for (const [key, value] of Object.entries(item)) {
    if (key === 'craftingrequirements' && !k.requirements) continue;
    if (key === 'enchantments') {
      if (k.enchantments.length === 0) continue;
      const list = (value as { enchantment: Obj | Obj[] }).enchantment;
      const kept = [list].flat().filter((e) => k.enchantments.includes(Number(e['@enchantmentlevel'])));
      out[key] = { ...(value as Obj), enchantment: kept };
      continue;
    }
    out[key] = value;
  }
  return out;
}

const [itemsPath, formattedPath, outDir = 'tests/fixtures/dumps'] = process.argv.slice(2);
if (!itemsPath || !formattedPath) throw new Error('usage: build-dump-fixture.ts <items.json> <formatted/items.json>');

const dump = JSON.parse(readFileSync(itemsPath, 'utf8')) as { items: Obj } & Obj;
const ids = new Set<string>();
const items: Obj = {};
for (const [kind, value] of Object.entries(dump.items)) {
  if (kind.startsWith('@') || kind === 'shopcategories') {
    items[kind] = value;
    continue;
  }
  const kept = ([value].flat() as Obj[])
    .filter((e) => KEEP.has(e['@uniquename'] as string))
    .map((e) => {
      const name = e['@uniquename'] as string;
      const k = KEEP.get(name)!;
      const level = Number(e['@enchantmentlevel'] ?? 0);
      ids.add(level > 0 ? `${name}@${level}` : name);
      k.enchantments.forEach((n) => ids.add(`${name}@${n}`));
      return trimItem(e, k);
    });
  if (kept.length > 0) items[kind] = kept;
}
const missing = [...KEEP.keys()].filter((n) => ![...ids].some((id) => id === n || id.startsWith(`${n}@`)));
if (missing.length > 0) throw new Error(`not in the dump: ${missing.join(', ')}`);

const formatted = (JSON.parse(readFileSync(formattedPath, 'utf8')) as Obj[]).filter((e) =>
  ids.has(e.UniqueName as string),
);

mkdirSync(join(outDir, 'formatted'), { recursive: true });
writeFileSync(join(outDir, 'items.json'), JSON.stringify({ ...dump, items }, null, 2) + '\n');
writeFileSync(join(outDir, 'formatted/items.json'), JSON.stringify(formatted, null, 2) + '\n');
console.log(`${ids.size} item rows, ${formatted.length} formatted entries written to ${outDir}`);
