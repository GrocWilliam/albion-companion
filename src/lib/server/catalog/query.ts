// Query-string schema of GET /api/items.
import { z } from 'zod';

export const itemsQuerySchema = z.object({
  q: z.string().optional(),
  tier: z.coerce.number().int().min(1).max(8).optional(),
  enchantment: z.coerce.number().int().min(0).max(4).optional(),
  category: z.string().optional(),
  lang: z.enum(['en', 'fr']).default('en'),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export type ItemsQuery = z.infer<typeof itemsQuerySchema>;
