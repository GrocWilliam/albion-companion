import { describe, expect, test } from 'bun:test';
import { ROOT } from '../support/repo.ts';
import { exists, isExecutable, repoText } from '../support/backup.ts';
import { join } from 'node:path';

describe('scripts/backup.test.ts and the scripts', () => {
  test('both scripts are executable and use set -euo pipefail', () => {
    for (const f of ['scripts/backup.sh', 'scripts/restore.sh']) {
      expect(exists(join(ROOT, f))).toBe(true);
      expect(isExecutable(f)).toBe(true);
      expect(repoText(f)).toContain('set -euo pipefail');
    }
  });

  test('scripts/backup.test.ts runs and passes under bun test', async () => {
    expect(exists(join(ROOT, 'scripts/backup.test.ts'))).toBe(true);
    const text = repoText('scripts/backup.test.ts');
    expect(text).toContain('backup.sh');
    expect(text).toContain('restore.sh');
    const proc = Bun.spawn(['bun', 'test', 'scripts/backup.test.ts', '--timeout', '60000'], {
      cwd: ROOT, stdout: 'pipe', stderr: 'pipe',
    });
    const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
    expect(code, out + err).toBe(0);
    expect(out + err).toMatch(/\b[1-9]\d* pass/);
  }, 180_000);

  test('CLAUDE.md scripts line mentions both scripts', () => {
    const line = repoText('CLAUDE.md').split('\n').find((l) => l.startsWith('- `scripts/`'));
    expect(line).toBeDefined();
    expect(line).toContain('backup.sh');
    expect(line).toContain('restore.sh');
  });
});
