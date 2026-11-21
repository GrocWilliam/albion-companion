// Loads the app's server configuration module (src/lib/server/config.ts) under Bun.
import { join } from 'node:path';
import { ROOT } from './repo.ts';

const CONFIG_MODULE = join(ROOT, 'src/lib/server/config.ts');

async function configModule(): Promise<Record<string, any>> {
  return import(CONFIG_MODULE);
}

/** The exported parseConfig function; throws if the module or the export is missing. */
export async function loadParseConfig(): Promise<(env: Record<string, string | undefined>) => Record<string, any>> {
  const { parseConfig } = await configModule();
  if (typeof parseConfig !== 'function') throw new Error('src/lib/server/config.ts does not export parseConfig()');
  return parseConfig;
}

/** The exported `config` object (parsed from process.env when the module loads). */
export async function loadedConfig(): Promise<Record<string, any>> {
  const { config } = await configModule();
  if (config === undefined) throw new Error('src/lib/server/config.ts does not export config');
  return config;
}
