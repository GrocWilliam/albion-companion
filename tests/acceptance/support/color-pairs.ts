// Shared acceptance helpers for the colour pairs the components use (#151): the extractor, the component sources, the
// blending of a translucent text colour, the imports of color-pairs.ts and the unit runs. Reads and actions only: the
// expected values stay in the frozen tests.
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve, dirname } from 'node:path';
import { ROOT } from './repo.ts';

export type ColorPair = { fg: string; bg: string; alpha: number };

/** `extractColorPairs(source)` of src/lib/ui/color-pairs.ts. */
export async function extractColorPairs(source: string): Promise<ColorPair[]> {
  const mod = await import(`${ROOT}/src/lib/ui/color-pairs.ts`);
  return mod.extractColorPairs(source);
}

/** Pairs as sorted `fg/bg@alpha` strings, to compare lists whose order the story does not fix. */
export function pairKeys(pairs: ColorPair[]): string[] {
  return pairs.map((p) => `${p.fg}/${p.bg}@${p.alpha}`).sort();
}

/** Text of a repository file. */
export function sourceOf(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8');
}

/** Every `src/**\/*.svelte` file plus `src/app.html`, as repository-relative paths. */
export function scannedSources(): string[] {
  const files = [...new Bun.Glob('src/**/*.svelte').scanSync({ cwd: ROOT })].filter((f) => !f.includes('node_modules'));
  return [...files.sort(), 'src/app.html'];
}

/** The text colour `fg` at opacity `alpha` blended over the opaque `bg` (#RRGGBB values), as #RRGGBB. */
export function blend(fg: string, bg: string, alpha: number): string {
  const rgb = (hex: string) => {
    const n = parseInt(hex.replace('#', ''), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const f = rgb(fg);
  const b = rgb(bg);
  return (
    '#' +
    f
      .map((c, i) => Math.round(c * alpha + b[i] * (1 - alpha)))
      .map((c) => c.toString(16).padStart(2, '0'))
      .join('')
  );
}

/** Module specifiers imported (static, dynamic or re-exported) by src/lib/ui/color-pairs.ts. */
export function colorPairsImports(): string[] {
  const text = sourceOf('src/lib/ui/color-pairs.ts');
  const specs = new Set<string>();
  for (const m of text.matchAll(/\b(?:import|export)\s[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]/g)) specs.add(m[1]);
  for (const m of text.matchAll(/\bimport\s*['"]([^'"]+)['"]/g)) specs.add(m[1]);
  for (const m of text.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) specs.add(m[1]);
  for (const m of text.matchAll(/\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) specs.add(m[1]);
  return [...specs];
}

/** Repository-relative path an import specifier of color-pairs.ts points to (`$lib` resolved), or the bare specifier. */
export function resolveColorPairsImport(spec: string): string {
  if (spec.startsWith('$lib/')) return join('src/lib', spec.slice('$lib/'.length));
  if (spec.startsWith('.')) return relative(ROOT, resolve(dirname(join(ROOT, 'src/lib/ui/color-pairs.ts')), spec));
  return spec;
}

export type RunResult = { code: number; output: string };

async function run(cmd: string[]): Promise<RunResult> {
  const proc = Bun.spawn(cmd, { cwd: ROOT, stdout: 'pipe', stderr: 'pipe', env: process.env });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  const output = stdout + stderr;
  if (code !== 0) console.log(`--- ${cmd.join(' ')} exited ${code}; last output:\n${output.slice(-4000)}`);
  return { code, output };
}

/** Runs `bun test <path>` from the repository root. */
export function bunTest(path: string): Promise<RunResult> {
  return run(['bun', 'test', '--timeout', '60000', path]);
}

/** Runs the frozen us-5 contrast tests (contrastRatio and contrast-pairs) of tests/acceptance/us-5/ui.test.ts. */
export function frozenUs5ContrastTests(): Promise<RunResult> {
  return run(['bun', 'test', './tests/acceptance/us-5/ui.test.ts', '-t', 'contrast']);
}

/**
 * Runs what `make unit` runs: its prerequisites with make (plus `svelte-kit sync`, as `make test` does first), then each of its `bun test` commands with a JUnit report.
 * Returns the exit code (non-zero if any command failed) and the test files the report lists.
 */
export async function runMakeUnit(): Promise<{ code: number; files: string[]; output: string }> {
  const dry = await run(['make', '-n', 'unit']);
  if (dry.code !== 0) return { code: dry.code, files: [], output: dry.output };
  const lines = dry.output.split('\n').map((l) => l.trim());
  const bunLines = lines.filter((l) => /^bun\s+test\b/.test(l));
  if (bunLines.length === 0) return { code: 1, files: [], output: `no bun test command in make -n unit:\n${dry.output}` };
  // Prerequisites (deps, paraglide) run through make itself; only the bun test lines get the extra reporter flags.
  const deps = await run(['make', 'paraglide']);
  if (deps.code !== 0) return { code: deps.code, files: [], output: deps.output };
  // The `$lib` alias comes from .svelte-kit/tsconfig.json, which `make test` generates (lint/build) before `make unit`.
  const sync = await run(['node_modules/.bin/svelte-kit', 'sync']);
  if (sync.code !== 0) return { code: sync.code, files: [], output: sync.output };
  let code = 0;
  let output = '';
  const files = new Set<string>();
  for (const [i, line] of bunLines.entries()) {
    const report = join(tmpdir(), `us151-junit-${process.pid}-${i}.xml`);
    const r = await run(['bash', '-c', `${line} --reporter=junit --reporter-outfile="$0"`, report]);
    if (r.code !== 0) code = r.code;
    output += r.output;
    try {
      const xml = readFileSync(report, 'utf8');
      for (const m of xml.matchAll(/<testsuite name="([^"]+\.test\.ts)"/g)) files.add(m[1]);
    } catch {
      // no report: the command failed before running tests
    } finally {
      Bun.spawnSync(['rm', '-f', report]);
    }
  }
  return { code, files: [...files], output };
}
