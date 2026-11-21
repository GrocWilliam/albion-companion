// The pure chart helpers of src/lib/ui/chart.ts (scaleLinear, timeTicks, linePath), loaded from the repository.
// Actions and reads only: the expected values stay in the frozen tests.
import { ROOT } from './repo.ts';

export type ChartModule = {
  scaleLinear: (domain: [number, number], range: [number, number]) => (x: number) => number;
  timeTicks: (from: number, to: number, count: number) => number[];
  linePath: (points: { x: number; y: number | null }[]) => string;
};

/** src/lib/ui/chart.ts; fails with a clear message when a function is missing. */
export async function chartModule(): Promise<ChartModule> {
  const mod = await import(`${ROOT}/src/lib/ui/chart.ts`);
  for (const name of ['scaleLinear', 'timeTicks', 'linePath']) {
    if (typeof mod[name] !== 'function') throw new Error(`src/lib/ui/chart.ts does not export ${name}()`);
  }
  return mod as ChartModule;
}

/** The number of move (`M`) commands of an SVG path. */
export const moveCount = (d: string): number => (d.match(/M/gi) ?? []).length;

export const HOUR_MS = 3_600_000;
export const DAY_MS = 86_400_000;
