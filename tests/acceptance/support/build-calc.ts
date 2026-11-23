// Pure build calculations (src/lib/calc/build.ts): calls and reads of its source. No assertions here.
import { readRepoFile, ROOT } from './repo.ts';

export const BUILD_MODULE = 'src/lib/calc/build.ts';

export type PowerItem = { slot: string; tier: number; enchantment: number; quality: number; twoHanded: boolean };
export type StatItem = { slot: string; twoHanded: boolean; values: Record<string, number> };
export type Stat = { theme: string; key: string; value: number };
export type CostLine = { slot: string; itemId: string; price: number | null; date: string | null };
export type Column = { itemPower: number | null; stats: Stat[] };
export type Diff = { abs: number; pct: number | null } | null;
export type CompareRow = {
  key: string;
  theme: string | null;
  values: (number | null)[];
  diffs: Diff[];
  best: number[];
};
export type Cost = {
  total: number;
  partial: boolean;
  items: { slot: string; itemId: string; price: number | null; date: string | null; stale: boolean; excluded: boolean }[];
};

type BuildModule = {
  buildItemPower: (items: PowerItem[]) => number | null;
  buildStats: (items: StatItem[]) => Stat[];
  buildCost: (lines: CostLine[], now: Date, staleAfterHours: number) => Cost;
  compareBuilds: (columns: Column[], ref: number) => CompareRow[];
};

async function mod(): Promise<BuildModule> {
  return (await import(`${ROOT}/${BUILD_MODULE}`)) as BuildModule;
}

export const NOW = new Date('2026-06-01T12:00:00.000Z');
export const hoursBefore = (h: number): string => new Date(NOW.getTime() - h * 3_600_000).toISOString();

export const gear = (slot: string, tier: number, enchantment: number, quality: number, twoHanded = false): PowerItem => ({
  slot,
  tier,
  enchantment,
  quality,
  twoHanded,
});

export async function powerOfBuild(items: PowerItem[]): Promise<number | null> {
  return (await mod()).buildItemPower(items);
}
export async function statsOfBuild(items: StatItem[]): Promise<Stat[]> {
  return (await mod()).buildStats(items);
}
export async function costOfBuild(lines: CostLine[], staleAfterHours: number): Promise<Cost> {
  return (await mod()).buildCost(lines, NOW, staleAfterHours);
}
export async function compare(columns: Column[], ref: number): Promise<CompareRow[]> {
  return (await mod()).compareBuilds(columns, ref);
}
export async function compareRow(columns: Column[], ref: number, key: string): Promise<CompareRow> {
  const row = (await compare(columns, ref)).find((r) => r.key === key);
  if (!row) throw new Error(`no compare row ${key}`);
  return row;
}
/** A column with only a stat (item power null). */
export const statColumn = (key: string, theme: string, value: number | null): Column => ({
  itemPower: null,
  stats: value === null ? [] : [{ theme, key, value }],
});

export const buildSource = (): string => readRepoFile(BUILD_MODULE);
export const buildImports = (): string[] =>
  buildSource()
    .split('\n')
    .filter((l) => /^\s*import\b/.test(l) || /\bfrom\s+['"]/.test(l));
