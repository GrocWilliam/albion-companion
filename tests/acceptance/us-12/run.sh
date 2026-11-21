#!/usr/bin/env bash
# Acceptance tests for #12: "Report data freshness at GET /api/health".
#
# Criteria (freshness.test.ts, one test each):
#   1. given a migrated empty db, GET /api/health answers 200 {"lastImportAt": null, "lastCollectorPassAt": null,
#      "staleAfterHours": 6}
#   2. given make import has run on the fixture, lastImportAt is an ISO 8601 timestamp within 5 minutes of now and
#      lastCollectorPassAt is null
#   3. given two imports, lastImportAt equals the second import's finished_at
#   4. given a data_runs row of kind collector newer than the last import, lastImportAt still equals the import's
#      finished_at
#   5. given the app started with STALE_AFTER_HOURS=3, staleAfterHours is 3
#   Boundary (implied by "the latest data_runs row with kind import"): a collector run with no import leaves
#   lastImportAt null.
#
# Tests run with `bun test`. The app is the built one (`make build` unless FORGE_PREBUILT is set), started twice
# through tests/acceptance/support/stack.sh, both on one migrated PostgreSQL 16 test database:
#   APP_URL          default settings (staleAfterHours 6)
#   STALE_APP_URL    STALE_AFTER_HOURS=3
# No browser and no network: the importer runs through `make import` on the committed dump fixture.
#
# Run from anywhere: bash tests/acceptance/us-12/run.sh

cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the app tests will fail"

# Settings of the default instance must come from the defaults, whatever the caller's environment says.
unset STALE_AFTER_HOURS

# A failed start leaves the URL unset, and the tests that need it report it.
if start_test_db; then
  start_app APP_URL "$DATABASE_URL" || true
  export STALE_AFTER_HOURS=3
  start_app STALE_APP_URL "$DATABASE_URL" || true
  unset STALE_AFTER_HOURS
fi

bun test ./tests/acceptance/us-12/freshness.test.ts
