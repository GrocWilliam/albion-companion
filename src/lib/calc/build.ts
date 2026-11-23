/** Pure build calculations shared by the sheet, the editor and the compare page. */
import { isStale } from '../age';
import { GEAR_SLOTS, STAT_FIELDS, THEMES, type Theme } from './buildFields';
import { itemPower } from './itemPower';

const round2 = (n: number): number => {
  const r = Math.round(Math.abs(n) * 100 + Number.EPSILON * 100) / 100;
  return n < 0 ? -r : r;
};

const isGear = (slot: string): boolean => (GEAR_SLOTS as readonly string[]).includes(slot);

export type PowerItem = { slot: string; tier: number; enchantment: number; quality: number; twoHanded: boolean };

/** Average item power over the gear slots; a two-handed main hand counts twice. Null without gear. */
export function buildItemPower(items: PowerItem[]): number | null {
  let sum = 0;
  let weight = 0;
  for (const it of items) {
    if (!isGear(it.slot)) continue;
    const w = it.slot === 'mainhand' && it.twoHanded ? 2 : 1;
    sum += itemPower(it.tier, it.enchantment, it.quality) * w;
    weight += w;
  }
  return weight === 0 ? null : round2(sum / weight);
}

export type Stat = { theme: Theme; key: string; value: number };

/** Sum of each STAT_FIELDS key over the items, sorted by theme order then key. */
export function buildStats(items: { slot: string; twoHanded: boolean; values: Record<string, number> }[]): Stat[] {
  const sums = new Map<string, number>();
  for (const it of items) {
    for (const [key, v] of Object.entries(it.values)) {
      if (!Object.hasOwn(STAT_FIELDS, key)) continue;
      sums.set(key, (sums.get(key) ?? 0) + v);
    }
  }
  return [...sums]
    .map(([key, value]) => ({ theme: STAT_FIELDS[key].theme, key, value: round2(value) }))
    .sort((a, b) => THEMES.indexOf(a.theme) - THEMES.indexOf(b.theme) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

export type CostLine = { slot: string; itemId: string; price: number | null; date: string | null };

export function buildCost(lines: CostLine[], now: Date, staleAfterHours: number) {
  const items = lines.map((l) => {
    const stale = isStale(l.date, staleAfterHours, now);
    return { slot: l.slot, itemId: l.itemId, price: l.price, date: l.date, stale, excluded: l.price === null || stale };
  });
  const total = items.reduce((s, i) => (i.excluded ? s : s + (i.price ?? 0)), 0);
  return { total, partial: items.some((i) => i.excluded), items };
}

export type Diff = { abs: number; pct: number | null };
export type CompareRow = {
  key: string;
  theme: Theme | null;
  values: (number | null)[];
  diffs: (Diff | null)[];
  best: number[];
};

export function compareBuilds(columns: { itemPower: number | null; stats: Stat[] }[], ref: number): CompareRow[] {
  if (!Number.isInteger(ref) || ref < 0 || ref >= columns.length)
    throw new RangeError(`invalid reference column ${ref}`);
  const row = (key: string, theme: Theme | null, values: (number | null)[]): CompareRow => {
    const r = values[ref];
    const diffs = values.map((v, i) => {
      if (i === ref || v === null || r === null) return null;
      const abs = v - r;
      return { abs: round2(abs), pct: r === 0 ? null : round2((abs / Math.abs(r)) * 100) };
    });
    const lower = STAT_FIELDS[key]?.lowerIsBetter === true;
    const present = values.filter((v): v is number => v !== null);
    const target = present.length === 0 ? null : lower ? Math.min(...present) : Math.max(...present);
    const best = target === null ? [] : values.flatMap((v, i) => (v === target ? [i] : []));
    return { key, theme, values, diffs, best };
  };
  const rows = [
    row(
      'itemPower',
      null,
      columns.map((c) => c.itemPower),
    ),
  ];
  const union = new Map<string, Theme>();
  for (const c of columns) for (const s of c.stats) union.set(s.key, s.theme);
  const keys = [...union].sort(
    ([ka, ta], [kb, tb]) => THEMES.indexOf(ta) - THEMES.indexOf(tb) || (ka < kb ? -1 : ka > kb ? 1 : 0),
  );
  for (const [key, theme] of keys) {
    rows.push(
      row(
        key,
        theme,
        columns.map((c) => c.stats.find((s) => s.key === key)?.value ?? null),
      ),
    );
  }
  return rows;
}
