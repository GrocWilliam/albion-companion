import { z } from 'zod';

/** The part of GET /api/health the home page reads. */
export const freshnessSchema = z.object({ lastImportAt: z.string().nullable() });
