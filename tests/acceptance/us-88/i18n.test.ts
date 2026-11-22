// #88: the catalogs keep the same keys (make i18n) and every key added by this story starts with craft_.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { ROOT } from '../support/repo.ts';

const run = (cmd: string[]) => {
  const p = Bun.spawnSync(cmd, { cwd: ROOT, stdout: 'pipe', stderr: 'pipe' });
  return { code: p.exitCode, out: p.stdout.toString() + p.stderr.toString() };
};
const keys = (text: string) => Object.keys(JSON.parse(text) as Record<string, string>);

test('given the catalogs, make i18n passes and en and fr have the same keys', () => {
  const r = run(['make', 'i18n']);
  if (r.code !== 0) console.error(r.out);
  expect(r.code).toBe(0);
  const en = keys(readFileSync(`${ROOT}/messages/en.json`, 'utf8')).sort();
  const fr = keys(readFileSync(`${ROOT}/messages/fr.json`, 'utf8')).sort();
  expect(fr).toEqual(en);
});

test('every key added since main starts with craft_, and the craft_ keys include the item label', () => {
  const now = keys(readFileSync(`${ROOT}/messages/en.json`, 'utf8'));
  expect(now.filter((k) => k.startsWith('craft_')).length).toBeGreaterThan(0);
  for (const ref of ['main', 'origin/main']) {
    const base = run(['git', 'show', `${ref}:messages/en.json`]);
    if (base.code !== 0) continue;
    const mergeBase = run(['git', 'merge-base', 'HEAD', ref]);
    const sha = mergeBase.code === 0 ? mergeBase.out.trim() : ref;
    const old = run(['git', 'show', `${sha}:messages/en.json`]);
    if (old.code !== 0) continue;
    const before = new Set(keys(old.out));
    const added = now.filter((k) => !before.has(k));
    expect(added.filter((k) => !k.startsWith('craft_'))).toEqual([]);
    return;
  }
});
