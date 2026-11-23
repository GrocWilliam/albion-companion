#!/usr/bin/env bash
# Acceptance tests for #123: "Build sheet: item power, stats by theme and cost in a city".
#
#   build-sheet.test.ts  item power 720 / 833.33 + no-store; stats = buildStats of the items' stats.values with
#                        labels (en, fr); catalogs hold builds_stat_*/builds_theme_* and statLabel fallback; cost in
#                        Caerleon (partial, excluded, stale), no partial when all priced, ?city=Martlock, server
#                        isolation; 400 invalid_query (city, lang); 404 build_not_found.
#
# "make test passes" is covered by us-8's toolchain test and CI.
# The app runs with PRICE_CACHE_SECONDS=0 so prices seeded between tests are seen, STALE_AFTER_HOURS=6.
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

export PRICE_CACHE_SECONDS=0
export STALE_AFTER_HOURS=6
make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the app tests will fail"

if start_test_db; then
  start_app SHEET_URL "$DATABASE_URL" || true
fi

bun test --timeout 60000 ./tests/acceptance/us-123/build-sheet.test.ts
