import { z } from 'zod';

export const PERIODS = ['24h', '7d', '30d'] as const;
export type Period = (typeof PERIODS)[number];
const PERIOD_MS: Record<Period, number> = { '24h': 86_400_000, '7d': 7 * 86_400_000, '30d': 30 * 86_400_000 };

/** `?period=` of the chart pages: 24h, 7d or 30d; missing or invalid → 7d. */
export const periodSchema = z.enum(PERIODS).catch('7d');

/** The [from, to] window of a period ending at `now`. */
export function periodRange(period: Period, now = new Date()): { from: Date; to: Date } {
  return { from: new Date(now.getTime() - PERIOD_MS[period]), to: now };
}
