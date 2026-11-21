// Server configuration parsed from environment variables by Zod.
// Never import `$env/*` here: Bun scripts (importer, tests) import this module outside SvelteKit.
import { z } from 'zod';
import { SERVERS } from '../servers';

export { SERVERS, type Server } from '../servers';

const configSchema = z.object({
  DATABASE_URL: z.string().min(1).default('postgres://albion:albion@localhost:5432/albion'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  DEFAULT_SERVER: z.enum(SERVERS).default('europe'),
  STALE_AFTER_HOURS: z.coerce.number().positive().default(6),
  PRICE_CACHE_SECONDS: z.coerce.number().int().min(0).default(120),
  DUMPS_DIR: z.string().min(1).default('tests/fixtures/dumps'),
});

export type Config = z.infer<typeof configSchema>;

/** Parses `env` into the app configuration; throws a ZodError on invalid values. Empty strings count as unset. */
export function parseConfig(env: Record<string, string | undefined>): Config {
  const keys = Object.keys(configSchema.shape) as (keyof Config)[];
  const picked = Object.fromEntries(keys.map((k) => [k, env[k] === '' ? undefined : env[k]]));
  return configSchema.parse(picked);
}

export const config: Config = parseConfig(process.env);
