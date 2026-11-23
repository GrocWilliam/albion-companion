import { z } from 'zod';
import { SERVERS } from '../../servers';
import { LOCATIONS } from '../../../../importer/locations';

export const CITY_IDS = LOCATIONS.map((l) => l.locationId);

const list = z
  .string()
  .transform((s) => s.split(',').map((v) => v.trim()))
  .pipe(z.array(z.string().min(1)));

export const pricesQuerySchema = z.object({
  items: list.pipe(z.array(z.string()).min(1).max(100)),
  cities: list.pipe(z.array(z.enum(CITY_IDS as [string, ...string[]])).min(1)).default(CITY_IDS),
  quality: z.coerce.number().int().min(1).max(5).default(1),
  server: z.enum(SERVERS).optional(),
});
export type PricesQuery = z.infer<typeof pricesQuerySchema>;

const DAY_MS = 86_400_000;
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/, 'must be an ISO date or datetime')
  .transform((s, ctx) => {
    const d = new Date(/T/.test(s) && !/(Z|[+-]\d{2}:\d{2})$/.test(s) ? `${s}Z` : s);
    if (Number.isNaN(d.getTime())) {
      ctx.addIssue({ code: 'custom', message: 'must be a valid date' });
      return z.NEVER;
    }
    return d;
  });

const range = z.object({ from: isoDate.optional(), to: isoDate.optional(), server: z.enum(SERVERS).optional() });

function resolveRange<T extends { from?: Date; to?: Date }>(v: T, ctx: z.RefinementCtx) {
  const to = v.to ?? new Date();
  const from = v.from ?? new Date(to.getTime() - 7 * DAY_MS);
  if (from.getTime() >= to.getTime()) {
    ctx.addIssue({ code: 'custom', path: ['from'], message: 'from must be before to' });
    return z.NEVER;
  }
  if (to.getTime() - from.getTime() > 366 * DAY_MS) {
    ctx.addIssue({ code: 'custom', path: ['from'], message: 'span must be at most 366 days' });
    return z.NEVER;
  }
  return { ...v, from, to };
}

export const historyQuerySchema = range
  .extend({
    item: z.string().min(1),
    city: z.string().min(1).optional(),
    quality: z.coerce.number().int().min(1).max(5).default(1),
    scale: z.coerce
      .number()
      .int()
      .refine((n) => n === 1 || n === 6 || n === 24, 'must be 1, 6 or 24')
      .default(6),
  })
  .transform(resolveRange);
export type HistoryQuery = z.infer<typeof historyQuerySchema>;

export const goldQuerySchema = range.transform(resolveRange);
export type GoldQuery = z.infer<typeof goldQuerySchema>;

const bool = z.enum(['0', '1', 'true', 'false']).transform((v) => v === '1' || v === 'true');

export const gapsQuerySchema = z
  .object({
    item: z.string().min(1).max(100).optional(),
    category: z.string().min(1).max(100).optional(),
    quality: z.coerce.number().int().min(1).max(5).default(1),
    premium: bool.default(false),
    server: z.enum(SERVERS).optional(),
    lang: z.enum(['en', 'fr']).default('en'),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .refine((v) => (v.item === undefined) !== (v.category === undefined), {
    message: 'exactly one of item or category is required',
    path: ['item'],
  });
export type GapsQuery = z.infer<typeof gapsQuerySchema>;
