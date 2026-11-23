// Query-string schema of GET /api/items.
import { z } from 'zod';
import { SLOTS } from '../../calc/buildFields';

export const itemsQuerySchema = z.object({
  q: z.string().optional(),
  tier: z.coerce.number().int().min(1).max(8).optional(),
  enchantment: z.coerce.number().int().min(0).max(4).optional(),
  category: z.string().optional(),
  slot: z.enum(SLOTS).optional(),
  // craftable=1 keeps only items with a recipe; craftable=0 or absent is no filter.
  craftable: z
    .enum(['0', '1'])
    .optional()
    .transform((v) => v === '1'),
  lang: z.enum(['en', 'fr']).default('en'),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export type ItemsQuery = z.infer<typeof itemsQuerySchema>;
