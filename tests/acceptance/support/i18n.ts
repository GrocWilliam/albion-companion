// i18n helpers: localizePath from src/lib/i18n.ts, the key-parity script, and message catalogs.
// Actions and reads only: the expected values stay in the frozen tests.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from './repo.ts';

/** localizePath(path, search, locale) exported by src/lib/i18n.ts. */
export async function localizePath(path: string, search: string, locale: string): Promise<string> {
  const mod = await import(`${ROOT}/src/lib/i18n.ts`);
  if (typeof mod.localizePath !== 'function') throw new Error('src/lib/i18n.ts does not export localizePath()');
  return mod.localizePath(path, search, locale);
}

export type RunResult = { code: number; output: string };

/** Runs `bun scripts/check-i18n.ts [messagesDir]` from the repository root. */
export async function checkI18n(messagesDir?: string): Promise<RunResult> {
  const args = ['bun', 'scripts/check-i18n.ts', ...(messagesDir ? [messagesDir] : [])];
  const proc = Bun.spawn(args, { cwd: ROOT, stdout: 'pipe', stderr: 'pipe' });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { code, output: stdout + stderr };
}

/** Message keys of `<messagesDir>/<file>` (default: the repository's messages/), without `$schema`-like keys. */
export function messageKeys(file: string, messagesDir = join(ROOT, 'messages')): string[] {
  const json = JSON.parse(readFileSync(join(messagesDir, file), 'utf8'));
  return Object.keys(json).filter((k) => !k.startsWith('$'));
}

/**
 * Removes `key` from `<messagesDir>/<file>`, editing only its line so the file stays formatted as before
 * (falls back to rewriting the JSON when the entry spans several lines).
 */
export function removeMessageKey(messagesDir: string, file: string, key: string): void {
  const path = join(messagesDir, file);
  const text = readFileSync(path, 'utf8');
  const expected = JSON.parse(text);
  delete expected[key];
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let edited = text
    .replace(new RegExp(`^[ \\t]*"${escaped}"[ \\t]*:[ \\t]*"(?:[^"\\\\\\n]|\\\\.)*"[ \\t]*,?[ \\t]*\\r?\\n`, 'm'), '')
    .replace(/,(\s*\}\s*)$/, '$1');
  try {
    if (JSON.stringify(JSON.parse(edited)) !== JSON.stringify(expected)) throw new Error('mismatch');
  } catch {
    edited = JSON.stringify(expected, null, 2) + '\n';
  }
  writeFileSync(path, edited);
}

/** A temporary copy of the repository's messages/ folder. */
export function copyOfMessages() {
  const dir = mkdtempSync(join(tmpdir(), 'acceptance-messages-'));
  cpSync(join(ROOT, 'messages'), dir, { recursive: true });
  return {
    dir,
    removeKey: (file: string, key: string) => removeMessageKey(dir, file, key),
    dispose: () => rmSync(dir, { recursive: true, force: true }),
  };
}
