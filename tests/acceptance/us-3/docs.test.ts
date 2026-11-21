// #3 criteria on docs/architecture.md and CLAUDE.md.
import { describe, expect, test } from 'bun:test';
import { architecture, claudeMd } from '../support/docs.ts';

describe('docs/architecture.md', () => {
  test('contains no embedded-postgres', () => {
    expect(architecture.text().includes('embedded-postgres')).toBe(false);
  });

  test('contains no .cache/go', () => {
    expect(architecture.text().includes('.cache/go')).toBe(false);
  });

  test('contains "Bun, Go and the PostgreSQL 16 server binaries come from the CI image"', () => {
    expect(architecture.text().includes('Bun, Go and the PostgreSQL 16 server binaries come from the CI image')).toBe(true);
  });

  test('the paragraph under the stack table is the new one, whole', () => {
    expect(
      architecture.hasLine(
        'No Python. No Docker in tests. Bun, Go and the PostgreSQL 16 server binaries come from the CI image; `make test` installs none of them.',
      ),
    ).toBe(true);
  });

  test('no longer mentions installing Bun from npm', () => {
    expect(architecture.text().includes('Bun from npm')).toBe(false);
  });

  test('the Test database row is the new one, whole', () => {
    expect(
      architecture.hasLine(
        '| Test database | PostgreSQL 16 from the CI image, started with initdb + pg_ctl | Real Postgres without root or Docker; used by TS and Go tests |',
      ),
    ).toBe(true);
  });

  test('Testing states the Go steps without the .cache/go install', () => {
    expect(architecture.section('Testing').includes('Go steps (`go vet`, `gofmt -l`, `go test ./...`) run only when `collector/go.mod` exists.')).toBe(true);
  });

  test('Testing states that test databases come from the image Postgres', () => {
    expect(architecture.section('Testing').includes('Test databases come from `scripts/test-db.ts` (PostgreSQL 16 from the image via initdb + pg_ctl, free port, migrated).')).toBe(true);
  });
});

describe('CLAUDE.md', () => {
  test('its first section no longer contains "not written yet"', () => {
    expect(claudeMd.firstSection().includes('not written yet')).toBe(false);
  });

  test('its Commands section lists make test, make build and make dev', () => {
    const commands = claudeMd.section('Commands');
    expect(commands.includes('make test')).toBe(true);
    expect(commands.includes('make build')).toBe(true);
    expect(commands.includes('make dev')).toBe(true);
  });
});
