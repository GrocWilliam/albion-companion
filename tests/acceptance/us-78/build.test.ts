import { describe, expect, test } from 'bun:test';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dir, '../../..');

function sh(cmd: string, cwd: string, env: Record<string, string> = {}) {
  const p = Bun.spawnSync(['bash', '-c', cmd], { cwd, env: { ...process.env, ...env }, stdout: 'pipe', stderr: 'pipe' });
  return { code: p.exitCode, out: p.stdout.toString() + p.stderr.toString() };
}

/** The `make` RUN commands of the Dockerfile's build stage, without the npm prune step. */
function buildStageMakeCommands(): string[] {
  const text = readFileSync(join(root, 'Dockerfile'), 'utf8').replace(/\\\n/g, ' ');
  const lines = text.split('\n');
  const start = lines.findIndex((l) => /^FROM\s+.*\sAS\s+build\s*$/i.test(l));
  expect(start).toBeGreaterThanOrEqual(0);
  const cmds: string[] = [];
  for (const l of lines.slice(start + 1)) {
    if (/^FROM\s/i.test(l)) break;
    const m = l.match(/^RUN\s+(.*)$/);
    if (m && /\bmake\b/.test(m[1])) cmds.push(m[1].split('&& npm prune')[0].trim());
  }
  return cmds;
}

function copyRepo(dir: string) {
  const files = sh('git ls-files -co --exclude-standard', root).out.split('\n').filter(Boolean);
  for (const f of files) {
    if (!existsSync(join(root, f))) continue;
    mkdirSync(join(dir, f, '..'), { recursive: true });
    cpSync(join(root, f), join(dir, f));
  }
  cpSync(join(root, 'node_modules'), join(dir, 'node_modules'), { recursive: true });
}

describe('us-78 make build without Go', () => {
  test('the Dockerfile build stage runs its web build with no go available', () => {
    const cmds = buildStageMakeCommands();
    expect(cmds.length).toBeGreaterThan(0);
    const dir = mkdtempSync(join(tmpdir(), 'us78-'));
    try {
      copyRepo(dir);
      const bin = join(dir, '.fakebin');
      mkdirSync(bin);
      writeFileSync(join(bin, 'go'), '#!/bin/sh\necho "go: not found" >&2\nexit 127\n');
      chmodSync(join(bin, 'go'), 0o755);
      const path = `${bin}:${process.env.PATH}`;
      for (const c of cmds) {
        const r = sh(c, dir, { PATH: path });
        expect(r.code).toBe(0);
      }
      expect(existsSync(join(dir, 'build', 'index.js'))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 300000);

  test('the image gets an executable /app/build/collector from the collector stage', () => {
    const text = readFileSync(join(root, 'Dockerfile'), 'utf8');
    expect(text).toMatch(/COPY\s+--from=collector\s+\S+\s+\/app\/build\/collector/);
    expect(text).toMatch(/AS\s+collector/i);
  });

  test('make build on a machine with Go creates build/collector', () => {
    const go = sh('command -v go', root);
    expect(go.code).toBe(0);
    rmSync(join(root, 'build', 'collector'), { force: true });
    const r = sh('make build', root);
    expect(r.code).toBe(0);
    expect(existsSync(join(root, 'build', 'collector'))).toBe(true);
    expect(sh('test -x build/collector', root).code).toBe(0);
  }, 300000);

  // Skipped: reran the whole suite on every commit; CI's `test` job runs make test and every run.sh on its own.
  test.skip('make test exits 0', () => {
    const r = sh('make test', root);
    if (r.code !== 0) console.log(r.out.slice(-3000));
    expect(r.code).toBe(0);
  }, 900000);
});
