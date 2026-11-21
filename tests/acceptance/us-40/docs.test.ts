// #40 criteria on docs/architecture.md (market architecture) and CLAUDE.md (still linking it).
// Each test reads the documented text and checks the lines the story gives. Tables and layout lines are compared with
// runs of spaces collapsed (column padding is not part of the text); everything else is compared as written.
import { describe, expect, test } from 'bun:test';
import { architecture, claudeMd } from '../support/docs.ts';

describe('docs/architecture.md (market architecture)', () => {
  test('given the repository, when docs/architecture.md is read, then its Data model table has the row `| gold_prices | server, ts, price (int) | server, ts |`', () => {
    expect(architecture.sectionLines('Data model')).toContain('| gold_prices | server, ts, price (int) | server, ts |');
  });

  test('given the repository, when docs/architecture.md is read, then its Configuration table has the PRICE_CACHE_SECONDS row with default `120`', () => {
    expect(architecture.sectionLines('Configuration (env vars)')).toContain(
      '| `PRICE_CACHE_SECONDS` | `120` | Web price cache TTL; 0 disables (tests) |',
    );
  });

  test('given the repository, when docs/architecture.md is read, then its Configuration table has the AODP_MAX_PER_5MIN row with default `250`', () => {
    expect(architecture.sectionLines('Configuration (env vars)')).toContain(
      '| `AODP_MAX_PER_5MIN` | `250` | Collector cap per rolling 300 s |',
    );
  });

  test('given the repository, when docs/architecture.md is read, then its Configuration table has the COLLECTOR_PASSES row with default `0`', () => {
    expect(architecture.sectionLines('Configuration (env vars)')).toContain(
      '| `COLLECTOR_PASSES` | `0` | Tests: run n passes then exit (0 = forever) |',
    );
  });

  test('given the repository, when docs/architecture.md is read, then its Configuration table has the COLLECTOR_CLOCK_SCALE row with default `1`', () => {
    expect(architecture.sectionLines('Configuration (env vars)')).toContain(
      '| `COLLECTOR_CLOCK_SCALE` | `1` | Tests: speeds up limiter windows, backoff and pass interval |',
    );
  });

  test('given the repository, when docs/architecture.md is read, then its Configuration table has the COLLECTOR_ENABLED row with default `1`', () => {
    expect(architecture.sectionLines('Configuration (env vars)')).toContain(
      '| `COLLECTOR_ENABLED` | `1` | Entrypoint starts `build/collector` in the background |',
    );
  });

  test('given the repository, when docs/architecture.md is read, then the AODP_MAX_RPM row is unchanged', () => {
    expect(architecture.sectionLines('Configuration (env vars)')).toContain('| `AODP_MAX_RPM` | `120` | Collector cap |');
  });

  test('given the repository, when docs/architecture.md is read, then Dependency rules contain the sentence about the collector being the only writer of the price tables', () => {
    expect(architecture.section('Dependency rules')).toContain(
      'The collector is the only writer of `price_snapshots`, `price_history` and `gold_prices`.',
    );
  });

  test("given the repository, when docs/architecture.md is read, then Dependency rules contain the exception for the item sheet's history chart", () => {
    expect(architecture.section('Dependency rules')).toContain(
      "Exception: the item sheet's history chart fetches `/api/prices/history` client-side after render.",
    );
  });

  test('given the repository, when docs/architecture.md is read, then the layout block lists lib/server/cache.ts', () => {
    expect(architecture.sectionLines('Shape and layout').some((l) => l.startsWith('lib/server/cache.ts'))).toBe(true);
  });

  test('given the repository, when docs/architecture.md is read, then the layout block lists lib/server/rate-limit.ts', () => {
    expect(architecture.sectionLines('Shape and layout').some((l) => l.startsWith('lib/server/rate-limit.ts'))).toBe(
      true,
    );
  });

  test('given the repository, when docs/architecture.md is read, then the layout block lists lib/server/request.ts', () => {
    expect(architecture.sectionLines('Shape and layout').some((l) => l.startsWith('lib/server/request.ts'))).toBe(true);
  });

  test('given the repository, when docs/architecture.md is read, then the layout block lists src/lib/age.ts with ageOf, isStale (pure)', () => {
    expect(architecture.sectionLines('Shape and layout')).toContain('src/lib/age.ts ageOf, isStale (pure)');
  });

  test('given the repository, when docs/architecture.md is read, then the collector layout line names internal/limit, internal/aodp, internal/store and internal/pass', () => {
    const collectorLine = architecture
      .sectionLines('Shape and layout')
      .find((l) => l.startsWith('collector/'));
    expect(collectorLine).toBeDefined();
    for (const pkg of ['internal/limit', 'internal/aodp', 'internal/store', 'internal/pass']) {
      expect(collectorLine).toContain(pkg);
    }
  });

  test('given the repository, when docs/architecture.md is read, then the data_runs row names the collector stats {requests, snapshots, history, gold, skippedBatches}', () => {
    const row = architecture.sectionLines('Data model').find((l) => l.startsWith('| data_runs |'));
    expect(row).toBeDefined();
    expect(row).toContain('{requests, snapshots, history, gold, skippedBatches}');
  });

  test('given the repository, when docs/architecture.md is read, then the Deployment section says the entrypoint starts the collector in the background with COLLECTOR_ENABLED=1 and keeps the web app running if it exits', () => {
    expect(architecture.sectionLines('Deployment').join(' ')).toContain(
      'starts the collector in the background (`COLLECTOR_ENABLED=1`; if it exits, the entrypoint logs it and the web app keeps running)',
    );
  });
});

describe('CLAUDE.md', () => {
  test('given the repository, when CLAUDE.md is read, then it still links docs/architecture.md', () => {
    expect(claudeMd.text()).toContain('](docs/architecture.md)');
  });
});
