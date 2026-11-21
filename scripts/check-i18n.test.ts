import { describe, expect, test } from 'bun:test';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { missingKeys, readKeys } from './check-i18n';

const ROOT = resolve(import.meta.dir, '..');

function run(dir?: string) {
  const proc = Bun.spawnSync(['bun', 'scripts/check-i18n.ts', ...(dir ? [dir] : [])], { cwd: ROOT });
  return { code: proc.exitCode, output: proc.stdout.toString() + proc.stderr.toString() };
}

describe('missingKeys', () => {
  test('is empty when the key sets match', () => {
    expect(missingKeys({ 'en.json': ['a', 'b'], 'fr.json': ['b', 'a'] })).toEqual([]);
  });

  test('names each key missing from each file', () => {
    expect(missingKeys({ 'en.json': ['a', 'c'], 'fr.json': ['b', 'c'] })).toEqual([
      'missing in en.json: b',
      'missing in fr.json: a',
    ]);
  });
});

describe('the repository catalogs', () => {
  test('use flat, namespaced string keys and share the same keys', () => {
    const en = readKeys(join(ROOT, 'messages/en.json'));
    expect(en.length).toBeGreaterThan(0);
    for (const key of en) expect(key).toMatch(/^(common|market|craft|builds|glossary)_[a-z0-9_]+$/);
    expect(readKeys(join(ROOT, 'messages/fr.json')).sort()).toEqual(en.sort());
    expect(run().code).toBe(0);
  });
});

describe('bun scripts/check-i18n.ts <dir>', () => {
  test('exits 1 and names the missing key', () => {
    const dir = mkdtempSync(join(tmpdir(), 'check-i18n-'));
    try {
      cpSync(join(ROOT, 'messages'), dir, { recursive: true });
      writeFileSync(join(dir, 'fr.json'), JSON.stringify({ $schema: 'x' }));
      const { code, output } = run(dir);
      expect(code).toBe(1);
      expect(output).toContain('missing in fr.json: common_app_name');
      expect(output).not.toContain('$schema');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('exits 1 when a catalog is missing or not an object', () => {
    const dir = mkdtempSync(join(tmpdir(), 'check-i18n-'));
    try {
      writeFileSync(join(dir, 'en.json'), '[]');
      expect(run(dir).code).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
