// Deployment files (Dockerfile, docker-compose.yml, docker/entrypoint.sh) and the entrypoint started directly on this
// machine (CI has no Docker). Actions and reads only: the expected values stay in the frozen tests.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getHealth, type HealthResponse } from './health.ts';
import type { Sql } from './db.ts';
import { ROOT } from './repo.ts';

export const ENTRYPOINT = 'docker/entrypoint.sh';

export type Instruction = { keyword: string; args: string };

/** The Dockerfile's instructions (comments dropped, `\` continuations joined), keyword upper-cased. [] if missing. */
export function dockerfileInstructions(): Instruction[] {
  const path = join(ROOT, 'Dockerfile');
  if (!existsSync(path)) return [];
  const logical: string[] = [];
  let current = '';
  for (const raw of readFileSync(path, 'utf8').split('\n')) {
    const line = raw.trim();
    if (current === '' && (line === '' || line.startsWith('#'))) continue;
    if (line.startsWith('#')) continue; // comment inside a continued instruction
    if (line.endsWith('\\')) {
      current += line.slice(0, -1) + ' ';
      continue;
    }
    current += line;
    if (current.trim()) logical.push(current.trim());
    current = '';
  }
  if (current.trim()) logical.push(current.trim());
  return logical.map((l) => {
    const m = /^(\S+)\s*([\s\S]*)$/.exec(l)!;
    return { keyword: m[1].toUpperCase(), args: m[2].trim() };
  });
}

/** Images of the FROM instructions (the `AS <name>` part and `--platform` flags dropped). */
export function dockerfileBaseImages(): string[] {
  return dockerfileInstructions()
    .filter((i) => i.keyword === 'FROM')
    .map((i) => i.args.split(/\s+/).filter((w) => !w.startsWith('--'))[0] ?? '');
}

/** Arguments of every instruction with that keyword (e.g. 'EXPOSE', 'RUN', 'ENTRYPOINT'). */
export const dockerfileArgs = (keyword: string): string[] =>
  dockerfileInstructions()
    .filter((i) => i.keyword === keyword.toUpperCase())
    .map((i) => i.args);

/** docker-compose.yml parsed (Bun's YAML parser), or null when the file is missing. */
export function composeFile(): Record<string, any> | null {
  const path = join(ROOT, 'docker-compose.yml');
  if (!existsSync(path)) return null;
  return Bun.YAML.parse(readFileSync(path, 'utf8')) as Record<string, any>;
}

/** The environment of a compose service as a map, whether written as a map or as a `KEY=value` list. */
export function composeServiceEnv(service: Record<string, any> | undefined): Record<string, string> {
  const env = service?.environment;
  if (!env) return {};
  if (Array.isArray(env)) {
    return Object.fromEntries(
      env.map((e: string) => {
        const i = String(e).indexOf('=');
        return i === -1 ? [String(e), ''] : [String(e).slice(0, i), String(e).slice(i + 1)];
      }),
    );
  }
  return Object.fromEntries(Object.entries(env).map(([k, v]) => [k, v === null ? '' : String(v)]));
}

/** `bash -n docker/entrypoint.sh`: its exit code and stderr. */
export function checkEntrypointSyntax(): { code: number; stderr: string } {
  const r = spawnSync('bash', ['-n', ENTRYPOINT], { cwd: ROOT, encoding: 'utf8' });
  return { code: r.status ?? -1, stderr: r.stderr };
}

/** A TCP port free on localhost now, in 10000-32767 and never 10080. */
export function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const tryOne = () => {
      const port = 10000 + Math.floor(Math.random() * 22000);
      if (port === 10080) return tryOne();
      const s = createServer();
      s.once('error', tryOne);
      s.listen(port, () => s.close(() => resolve(port)));
    };
    tryOne();
  });
}

/** Turns a migrated test database back into an empty, unmigrated one (no tables, no drizzle journal). */
export async function makeUnmigrated(sql: Sql): Promise<void> {
  await sql.unsafe('drop schema if exists drizzle cascade');
  await sql.unsafe('drop schema public cascade');
  await sql.unsafe('create schema public');
}

/** Number of `data_runs` rows of kind `import`. */
export const importRunCount = async (sql: Sql) =>
  (await sql`select count(*)::int as n from data_runs where kind = 'import'`)[0].n as number;

export type RunningEntrypoint = {
  base: string;
  /** Whether the process (group) has exited. */
  exited: () => boolean;
  /** Everything it printed so far. */
  output: () => string;
  /** SIGTERM to its process group, SIGKILL after `ms`; resolves once it has exited. */
  stop: (ms?: number) => Promise<void>;
};

/**
 * Starts `bash docker/entrypoint.sh` the way the image would, with START_POSTGRES=0, APP_DIR=<repo>, that
 * DATABASE_URL and PORT=<port>. It runs from an unrelated temp folder (the script must work from APP_DIR itself) and
 * with DUMPS_DIR unset (the bundled sample is the default).
 */
export function startEntrypoint(
  databaseUrl: string,
  port: number,
  extraEnv: Record<string, string> = {},
): RunningEntrypoint {
  // COLLECTOR_ENABLED=0 unless the caller overrides it: no test may start a collector that calls the real AODP.
  const env: Record<string, string | undefined> = {
    ...process.env,
    COLLECTOR_ENABLED: '0',
    // Same for backups: no test schedules one unless it asks.
    BACKUP_ENABLED: '0',
    START_POSTGRES: '0',
    APP_DIR: ROOT,
    DATABASE_URL: databaseUrl,
    PORT: String(port),
    ...extraEnv,
  };
  delete env.DUMPS_DIR;
  const child: ChildProcess = spawn('bash', [join(ROOT, ENTRYPOINT)], {
    cwd: mkdtempSync(join(tmpdir(), 'acceptance-entrypoint-')),
    env: env as Record<string, string>,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  let out = '';
  let done = false;
  const exitedP = new Promise<void>((resolve) =>
    child.once('exit', () => {
      done = true;
      resolve();
    }),
  );
  child.stdout!.on('data', (d) => (out += d));
  child.stderr!.on('data', (d) => (out += d));
  const signal = (sig: NodeJS.Signals) => {
    try {
      process.kill(-child.pid!, sig);
    } catch {
      /* already gone */
    }
  };
  return {
    base: `http://localhost:${port}`,
    exited: () => done,
    output: () => out,
    stop: async (ms = 10_000) => {
      signal('SIGTERM');
      const timedOut = await Promise.race([exitedP.then(() => false), Bun.sleep(ms).then(() => true)]);
      if (timedOut) {
        signal('SIGKILL');
        await exitedP;
      } else signal('SIGKILL'); // leftovers of the group, if any
    },
  };
}

/**
 * Polls GET /health of a running entrypoint until it answers 200 or `ms` elapse (or the process exits). Returns the
 * last response, or null if it never answered. Prints the entrypoint output when it did not reach 200.
 */
export async function waitForHealth(run: RunningEntrypoint, ms: number): Promise<HealthResponse | null> {
  const deadline = Date.now() + ms;
  let last: HealthResponse | null = null;
  while (Date.now() < deadline && !run.exited()) {
    try {
      last = await getHealth(run.base);
      if (last.status === 200) return last;
    } catch {
      /* not listening yet */
    }
    await Bun.sleep(250);
  }
  console.log(`--- docker/entrypoint.sh output (exited: ${run.exited()}):\n${run.output().slice(-4000)}`);
  return last;
}

/** GET /api/items?q=<q> on a server at `base` (not BASE_URL): its status and JSON body (null when not JSON). */
export async function searchItemsAt(base: string, q: string): Promise<{ status: number; body: any }> {
  const res = await fetch(`${base}/api/items?q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(10_000) });
  const text = await res.text();
  let body: any = null;
  try {
    body = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, body };
}

// ---- #46: the collector in the image ----

/** FROM stages of the Dockerfile: image and optional stage name (lower-cased). */
export function dockerfileStages(): { image: string; name: string | null }[] {
  return dockerfileInstructions()
    .filter((i) => i.keyword === 'FROM')
    .map((i) => {
      const words = i.args.split(/\s+/).filter((w) => !w.startsWith('--'));
      const as = words.findIndex((w) => w.toUpperCase() === 'AS');
      return { image: words[0] ?? '', name: as === -1 ? null : (words[as + 1] ?? '').toLowerCase() };
    });
}

/** The `--from=<stage>` and the arguments of every COPY instruction that has a --from. */
export function dockerfileCopiesFrom(): { from: string; args: string }[] {
  return dockerfileArgs('COPY').flatMap((a) => {
    const m = /--from=(\S+)/.exec(a);
    return m ? [{ from: m[1].toLowerCase(), args: a }] : [];
  });
}

/** A copy of the built app in a new temp dir (APP_DIR) without build/collector. node_modules is linked, not copied. */
export function copyAppWithoutCollector(): string {
  const dir = mkdtempSync(join(tmpdir(), 'acceptance-app-'));
  for (const p of ['build', 'drizzle', 'importer', 'src', 'package.json', 'tests/fixtures/dumps'])
    if (existsSync(join(ROOT, p))) {
      mkdirSync(join(dir, p, '..'), { recursive: true });
      cpSync(join(ROOT, p), join(dir, p), { recursive: true });
    }
  symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
  rmSync(join(dir, 'build', 'collector'), { force: true });
  return dir;
}

export const removeDir = (dir: string) => rmSync(dir, { recursive: true, force: true });

// ---- #159: the daily backup in the entrypoint ----

/** Seconds from `now` to the next 04:00:00 UTC (the next day's when it is exactly 04:00:00). */
export function secondsUntilNextBackup(now = new Date()): number {
  const t = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 4, 0, 0);
  let diff = Math.floor((t - now.getTime()) / 1000);
  if (diff <= 0) diff += 86_400;
  return diff;
}

/** The `<n>` of the first `next backup in <n> s` line of an output, or null. */
export function nextBackupSeconds(output: string): number | null {
  const m = /next backup in (\d+) s/.exec(output);
  return m ? Number(m[1]) : null;
}

/** Distance between two second-of-day offsets, around the 86,400 s cycle. */
export const cyclicDistance = (a: number, b: number): number => {
  const d = Math.abs(a - b) % 86_400;
  return Math.min(d, 86_400 - d);
};

/** Polls `run.output()` until it matches `re` (returns true) or `ms` elapse / the process exits (false). */
export async function waitForOutput(run: RunningEntrypoint, re: RegExp, ms: number): Promise<boolean> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (re.test(run.output())) return true;
    if (run.exited()) return re.test(run.output());
    await Bun.sleep(200);
  }
  return re.test(run.output());
}

/**
 * A directory holding a fake `sleep`: its first call returns at once, the following ones run the real sleep. Put it
 * first in PATH. Returns the directory and a PATH value.
 */
export function fakeSleepPath(): { dir: string; path: string } {
  const dir = mkdtempSync(join(tmpdir(), 'acceptance-fakesleep-'));
  const real = spawnSync('bash', ['-c', 'command -v sleep'], { encoding: 'utf8' }).stdout.trim();
  const marker = join(dir, 'called');
  writeFileSync(
    join(dir, 'sleep'),
    `#!/usr/bin/env bash\nif [ ! -e '${marker}' ]; then : > '${marker}'; exit 0; fi\nexec '${real}' "$@"\n`,
  );
  chmodSync(join(dir, 'sleep'), 0o755);
  return { dir, path: `${dir}:${process.env.PATH ?? ''}` };
}

/** The `COPY` instructions of the Dockerfile that have no --from (files of the build context). */
export const dockerfileContextCopies = (): string[] => dockerfileArgs('COPY').filter((a) => !/--from=/.test(a));

/** Source of the `startEntrypoint` function in support/deploy.ts. */
export function startEntrypointSource(): string {
  const src = readFileSync(join(ROOT, 'tests/acceptance/support/deploy.ts'), 'utf8');
  const i = src.indexOf('export function startEntrypoint(');
  const j = src.indexOf('\n}\n', i);
  return src.slice(i, j);
}
