// Pure helpers of the SVG LineChart: scales, ticks and path data. No DOM, no server import.

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/** A linear map from `domain` to `range`; a zero-width domain maps every value to the middle of the range. */
export function scaleLinear(domain: [number, number], range: [number, number]): (x: number) => number {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  if (d1 === d0) {
    const mid = (r0 + r1) / 2;
    return () => mid;
  }
  const k = (r1 - r0) / (d1 - d0);
  return (x) => r0 + (x - d0) * k;
}

const HOUR_STEPS = [1, 2, 3, 6, 12, 24, 48].map((h) => h * HOUR_MS);
const DAY_STEPS = [1, 2, 3, 5, 7, 10, 14, 15, 30, 60, 90, 180, 365].map((d) => d * DAY_MS);

function ticksWithStep(from: number, to: number, step: number): number[] {
  const out: number[] = [];
  for (let t = Math.ceil(from / step) * step; t <= to; t += step) out.push(t);
  return out;
}

/**
 * At most `count` ascending timestamps (ms) within [from, to], on whole UTC hours when the span is at most 2 days,
 * else on UTC midnights. Steps are multiples of the unit counted from the epoch, so the alignment holds.
 */
export function timeTicks(from: number, to: number, count: number): number[] {
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from || count < 1) return [];
  const steps = to - from <= 2 * DAY_MS ? HOUR_STEPS : DAY_STEPS;
  const unit = steps[0];
  for (const step of steps) {
    if (Math.floor((to - from) / step) + 1 <= count) return ticksWithStep(from, to, step);
  }
  // Very long spans: a whole number of units large enough for `count` ticks.
  const step = Math.ceil((to - from) / unit / Math.max(count - 1, 1)) * unit;
  return ticksWithStep(from, to, step).slice(0, count);
}

/** Round, readable value ticks (1, 2 or 5 × 10^k apart) covering [min, max]; the first and last bound the domain. */
export function niceTicks(min: number, max: number, count: number): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  if (max < min) [min, max] = [max, min];
  if (max === min) return [min];
  const raw = (max - min) / Math.max(count - 1, 1);
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 5, 10].find((f) => f * pow >= raw) ?? 10) * pow;
  const decimals = Math.max(0, -Math.floor(Math.log10(step)));
  const start = Math.floor(min / step);
  const end = Math.ceil(max / step);
  const out: number[] = [];
  for (let i = start; i <= end; i++) out.push(Number((i * step).toFixed(decimals)));
  return out;
}

const fmt = (n: number) => String(Math.round(n * 100) / 100);

/** SVG path data `M x,y L x,y …` (2 decimals); a null y breaks the line, the next point starting a new `M`. */
export function linePath(points: { x: number; y: number | null }[]): string {
  let d = '';
  let pen = false;
  for (const p of points) {
    if (p.y === null || !Number.isFinite(p.y)) {
      pen = false;
      continue;
    }
    d += `${pen ? 'L' : 'M'}${fmt(p.x)},${fmt(p.y)}`;
    pen = true;
  }
  return d;
}
