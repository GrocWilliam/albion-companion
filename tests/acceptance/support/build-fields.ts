// The build fields module (src/lib/calc/buildFields.ts), docs/dumps.md "Build fields" section and the raw fixture.
// Reads only: expected values stay in the frozen tests.
import { join } from 'node:path';
import { ROOT } from './repo.ts';
import { doc } from './docs.ts';
import { fixtureDumps, type ParseResult } from './dumps.ts';

export type StatField = { theme: string; lowerIsBetter: boolean };
export type BuildFields = {
  SLOTS: string[];
  GEAR_SLOTS: string[];
  THEMES: string[];
  STAT_FIELDS: Record<string, StatField>;
};

export async function buildFields(): Promise<BuildFields> {
  const mod: Record<string, any> = await import(join(ROOT, 'src/lib/calc/buildFields.ts'));
  return mod as BuildFields;
}

/** Items of a parsed fixture whose raw `stats.slottype` is `slot`. */
export const itemsInSlot = (r: ParseResult, slot: string) =>
  r.items.filter((i) => (i.stats as Record<string, string> | undefined)?.slottype === slot);

export const statsOf = (i: ParseResult['items'][number]) => (i.stats ?? {}) as Record<string, string>;

/** Rows of the `## Build fields` table: field (without `@` or backticks), theme, lower-is-better cell. */
export function buildFieldsDocRows(): { field: string; theme: string; lower: string }[] {
  const rows: { field: string; theme: string; lower: string }[] = [];
  for (const line of doc('docs/dumps.md').section('Build fields').split('\n')) {
    const t = line.trim();
    if (!t.startsWith('|')) continue;
    const cells = t.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    if (cells.length < 4) continue;
    const field = cells[0].replace(/`/g, '').trim();
    if (!field.startsWith('@')) continue;
    rows.push({ field: field.slice(1), theme: cells[2].replace(/`/g, '').trim(), lower: cells[3].trim().toLowerCase() });
  }
  return rows;
}

export const dumpsDocText = () => doc('docs/dumps.md').text();

/** Attribute names (`@x`) present on raw fixture items whose `@slottype` is one of `slots`. */
export function rawAttributesOnSlotItems(slots: readonly string[]): Set<string> {
  const found = new Set<string>();
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>;
      if (typeof o['@slottype'] === 'string' && slots.includes(o['@slottype'] as string)) {
        for (const k of Object.keys(o)) if (k.startsWith('@')) found.add(k.slice(1));
      }
      Object.values(o).forEach(walk);
    }
  };
  walk(fixtureDumps().items);
  return found;
}
