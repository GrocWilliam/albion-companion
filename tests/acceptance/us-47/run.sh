#!/usr/bin/env bash
# Acceptance tests for #47: "Serve the latest prices at GET /api/prices and the last collector pass in /api/health".
#
#   config-age.test.ts  PRICE_CACHE_SECONDS in parseConfig (default 120, '0', '-1' / 'abc' throw);
#                       isStale (null, 7 h, 5 h 59 min, exactly 6 h)
#   prices.test.ts      GET /api/prices: 8 entries ordered by location id with the latest snapshot values, newest
#                       snapshot wins, stale (7 h/7 h, 1 h/1 h, 7 h/1 h), missing key = nulls + stale, cities and
#                       quality filters, 400 invalid_query cases and exactly 100 ids, server cookie / ?server= /
#                       DEFAULT_SERVER, cache 120 vs 0; /api/health lastCollectorPassAt (ISO, null, latest);
#                       bash tests/acceptance/us-12/run.sh exits 0.
#
# Decisions: snapshots are seeded with SQL, except one test that runs build/collector once against the fake AODP
# (support/aodp.ts, tests/fixtures/aodp/); no network. The story lists
# the 8 cities with Bridgewatch before Brecilien, which contradicts "ordered by location id"; the test follows the
# rule (plain sort of the ids).
# One test database and three instances of the built app (make build unless FORGE_PREBUILT is set):
#   NOCACHE_URL PRICE_CACHE_SECONDS=0 | CACHED_URL PRICE_CACHE_SECONDS=120 | WEST_URL cache 0 + DEFAULT_SERVER=west
#
# Run from anywhere: bash tests/acceptance/us-47/run.sh

cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the app tests will fail"

unset STALE_AFTER_HOURS DEFAULT_SERVER PRICE_CACHE_SECONDS

if start_test_db; then
  export PRICE_CACHE_SECONDS=0
  start_app NOCACHE_URL "$DATABASE_URL" || true
  DEFAULT_SERVER=west start_app WEST_URL "$DATABASE_URL" || true
  export PRICE_CACHE_SECONDS=120
  start_app CACHED_URL "$DATABASE_URL" || true
  unset PRICE_CACHE_SECONDS
fi

bun test --timeout 60000 ./tests/acceptance/us-47/config-age.test.ts ./tests/acceptance/us-47/prices.test.ts
