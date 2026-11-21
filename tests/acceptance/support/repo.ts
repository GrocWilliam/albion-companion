// Shared acceptance helpers for the repository itself: its files, a clean copy of the checkout, and make targets.
// Actions and reads only: the expected values stay in the frozen tests.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

export const ROOT = resolve(import.meta.dir, '../../..');

// Folders the toolchain generates: never part of a clean checkout.
const GENERATED = /^(node_modules|build|\.svelte-kit|\.cache)(\/|$)/;

export type MakeResult = { code: number; output: string };

/**
 * Runs `make <target>` in `dir` (with `env` added to the environment), returning its exit code and combined output
 * (printed tail on failure).
 */
export async function make(dir: string, target: string, env: Record<string, string> = {}): Promise<MakeResult> {
  const proc = Bun.spawn(['make', target], {
    cwd: dir,
    stdout: 'pipe',
    stderr: 'pipe',
    env: { ...process.env, ...env },
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  const output = stdout + stderr;
  if (code !== 0) console.log(`--- make ${target} exited ${code}; last output:\n${output.slice(-4000)}`);
  return { code, output };
}

/**
 * A clean checkout of the current working tree (tracked and untracked, non-ignored files) in a temp folder,
 * without node_modules, build, .svelte-kit or .cache.
 */
export function cleanCheckout() {
  const dir = mkdtempSync(join(tmpdir(), 'acceptance-checkout-'));
  const listed = spawnSync('git', ['ls-files', '-z', '-co', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' });
  if (listed.status !== 0) throw new Error(`git ls-files failed: ${listed.stderr}`);
  const files = [...new Set(listed.stdout.split('\0'))].filter(
    (f) => f && !GENERATED.test(f) && existsSync(join(ROOT, f)),
  );
  const tar = spawnSync('bash', ['-c', `tar --null -T - -cf - | tar -xf - -C "$0"`, dir], {
    cwd: ROOT,
    input: files.join('\0'),
  });
  if (tar.status !== 0) throw new Error(`copying the checkout failed: ${tar.stderr}`);
  return checkoutAt(dir);
}

export function checkoutAt(dir: string) {
  return {
    dir,
    has: (path: string) => existsSync(join(dir, path)),
    remove: (path: string) => rmSync(join(dir, path), { recursive: true, force: true }),
    write: (path: string, text: string) => {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    },
    make: (target: string, env: Record<string, string> = {}) => make(dir, target, env),
    // Deleting a checkout holding node_modules can exceed bun's 5 s hook timeout: remove it in a detached process.
    dispose: () => {
      spawn('rm', ['-rf', dir], { detached: true, stdio: 'ignore' }).unref();
    },
  };
}

/** The repository under test (the current working tree). */
export const repo = checkoutAt(ROOT);

/** Text of a repository file. */
export function readRepoFile(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8');
}

/** Runs `bash <relPath>` from the repository root (a story's run.sh), returning its exit code and output. */
export async function runScript(relPath: string): Promise<MakeResult> {
  const proc = Bun.spawn(['bash', relPath], { cwd: ROOT, stdout: 'pipe', stderr: 'pipe', env: process.env });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { code, output: stdout + stderr };
}

/** package.json as an object. */
export function packageJson(): Record<string, any> {
  return JSON.parse(readRepoFile('package.json'));
}

/** Every dependency name package.json lists, whatever the dependency kind. */
export function listedDependencies(): string[] {
  const pkg = packageJson();
  const kinds = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];
  return kinds.flatMap((k) => Object.keys(pkg[k] ?? {}));
}

/** compilerOptions as written in tsconfig.json (JSON with comments, parsed by the project's TypeScript). */
export function tsconfigCompilerOptions(): Record<string, unknown> {
  const ts = createRequire(join(ROOT, 'package.json'))('typescript');
  const parsed = ts.parseConfigFileTextToJson('tsconfig.json', readRepoFile('tsconfig.json'));
  if (parsed.error) throw new Error(`tsconfig.json does not parse: ${JSON.stringify(parsed.error.messageText)}`);
  return parsed.config?.compilerOptions ?? {};
}
