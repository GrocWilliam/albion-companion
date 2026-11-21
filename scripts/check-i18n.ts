// Key parity of the message catalogs: `bun scripts/check-i18n.ts [messagesDir]` (default `messages`).
// Exits 0 when en.json and fr.json have the same keys, else 1 with one `missing in <file>: <key>` line per gap.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

export const CATALOGS = ['en.json', 'fr.json'] as const;

const catalogSchema = z.record(z.string(), z.unknown());

/** Message keys of a catalog file, without `$schema`-like metadata keys. */
export function readKeys(path: string): string[] {
  const catalog = catalogSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
  return Object.keys(catalog).filter((key) => !key.startsWith('$'));
}

/** One `missing in <file>: <key>` line for every key a catalog lacks but another one has. */
export function missingKeys(catalogs: Record<string, string[]>): string[] {
  const all = new Set(Object.values(catalogs).flat());
  const lines: string[] = [];
  for (const [file, keys] of Object.entries(catalogs)) {
    const present = new Set(keys);
    for (const key of [...all].sort()) if (!present.has(key)) lines.push(`missing in ${file}: ${key}`);
  }
  return lines;
}

if (import.meta.main) {
  const dir = process.argv[2] ?? 'messages';
  let lines: string[];
  try {
    lines = missingKeys(Object.fromEntries(CATALOGS.map((file) => [file, readKeys(join(dir, file))])));
  } catch (error) {
    console.error(`check-i18n: cannot read the catalogs in ${dir}: ${(error as Error).message}`);
    process.exit(1);
  }
  if (lines.length > 0) {
    for (const line of lines) console.error(line);
    process.exit(1);
  }
  console.log(`check-i18n: ${CATALOGS.join(' and ')} have the same keys`);
}
