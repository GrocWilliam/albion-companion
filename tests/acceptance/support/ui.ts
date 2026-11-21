// Shared acceptance helpers for the UI foundation (#5): token source, contrast maths, app.css, fonts.
// Reads only: expected values stay in the frozen tests.
import { spawnSync } from 'node:child_process';
import { ROOT, readRepoFile } from './repo.ts';

export type Pair = { fg: string; bg: string; large?: boolean };

/** `colors` exported by src/lib/ui/tokens.ts. */
export async function tokenColors(): Promise<Record<string, string>> {
  return (await import(`${ROOT}/src/lib/ui/tokens.ts`)).colors;
}

/** contrastRatio from src/lib/ui/contrast.ts. */
export async function contrastRatio(fg: string, bg: string): Promise<number> {
  const mod = await import(`${ROOT}/src/lib/ui/contrast.ts`);
  return mod.contrastRatio(fg, bg);
}

/** The list exported by src/lib/ui/contrast-pairs.ts: pairs of token names (or hex values) with `large`. */
export async function contrastPairs(): Promise<Pair[]> {
  const mod = await import(`${ROOT}/src/lib/ui/contrast-pairs.ts`);
  const list = Object.values(mod).find((v) => Array.isArray(v)) as Pair[] | undefined;
  if (!list) throw new Error('contrast-pairs.ts exports no list');
  return list;
}

/** Resolves a pair side, written as a token name or as a hex value, to a hex value. */
export function resolveColor(side: string, colors: Record<string, string>): string {
  return colors[side] ?? side;
}

/** Text of src/app.css. */
export function appCss(): string {
  return readRepoFile('src/app.css');
}

/** `--color-<token>: <hex>` declarations found inside the @theme block(s) of src/app.css. */
export function themeColors(): Record<string, string> {
  const css = appCss();
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/@theme[^{]*\{([^}]*)\}/g)) {
    for (const d of m[1].matchAll(/--color-([\w-]+)\s*:\s*(#[0-9a-fA-F]{3,8})\s*;/g)) out[d[1]] = d[2];
  }
  return out;
}

/** Tracked or untracked (non-ignored) files of the repository whose name ends with one of the extensions. */
export function repoFilesWithExtension(extensions: string[]): string[] {
  const r = spawnSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ls-files failed: ${r.stderr}`);
  return r.stdout
    .split('\n')
    .filter((f) => f && !f.startsWith('node_modules/') && extensions.some((e) => f.toLowerCase().endsWith(e)));
}

/** Contents of the `*.test.ts` files under `rel` in a checkout directory. */
export function unitTestsIn(dir: string, rel: string): string[] {
  const r = spawnSync('bash', ['-c', `find "${rel}" -name '*.test.ts' -exec cat {} + 2>/dev/null`], {
    cwd: dir,
    encoding: 'utf8',
  });
  return r.stdout ? [r.stdout] : [];
}
