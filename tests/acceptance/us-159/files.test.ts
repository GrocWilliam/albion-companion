// #159 criteria on the deployment files: entrypoint syntax, Dockerfile COPY, docker-compose.yml, deploy.ts default.
import { describe, expect, test } from 'bun:test';
import {
  checkEntrypointSyntax,
  composeFile,
  composeServiceEnv,
  dockerfileContextCopies,
  startEntrypointSource,
} from '../support/deploy.ts';

describe('given bash -n docker/entrypoint.sh', () => {
  test('it exits 0', () => {
    const r = checkEntrypointSyntax();
    expect(r.stderr).toBe('');
    expect(r.code).toBe(0);
  });
});

describe('given the Dockerfile', () => {
  test('a COPY line copies scripts/backup.sh and scripts/restore.sh into the scripts folder of the runtime stage', () => {
    const line = dockerfileContextCopies().find((a) => a.includes('scripts/backup.sh') && a.includes('scripts/restore.sh'));
    expect(line).toBeDefined();
    const words = line!.split(/\s+/).filter((w) => !w.startsWith('--'));
    expect(['./scripts/', '/app/scripts/']).toContain(words[words.length - 1]);
  });
});

describe('given docker-compose.yml', () => {
  test('its services are web and postgres', () => {
    expect(Object.keys(composeFile()?.services ?? {}).sort()).toEqual(['postgres', 'web']);
  });
  test('web has the volume backups:/var/lib/postgresql/backups', () => {
    expect(composeFile()?.services?.web?.volumes).toContain('backups:/var/lib/postgresql/backups');
  });
  test('the top-level volumes have backups and pgdata', () => {
    const names = Object.keys(composeFile()?.volumes ?? {});
    expect(names).toContain('backups');
    expect(names).toContain('pgdata');
  });
  test("web's START_POSTGRES is 0", () => {
    expect(composeServiceEnv(composeFile()?.services?.web).START_POSTGRES).toBe('0');
  });
});

describe('given tests/acceptance/support/deploy.ts', () => {
  test("startEntrypoint's default env sets BACKUP_ENABLED to 0", () => {
    expect(startEntrypointSource()).toMatch(/BACKUP_ENABLED:\s*'0'/);
  });
});
