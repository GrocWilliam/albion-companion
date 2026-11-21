#!/usr/bin/env bash
# Acceptance tests for #48: "Serve price histories and gold prices at GET /api/prices/history and GET /api/gold".
#
#   history-gold.test.ts  one test per criterion: history for a city (no locationId) and for all cities (locationId,
#                         ordered by ts then locationId), scale filter/default, from/to range (and inclusive bounds,
#                         366-day span), 400 invalid_query cases, empty results, server cookie; gold ({ts, price},
#                         server, from), and one real collector pass against the fake AODP listing gold.json.
# Rows are seeded with SQL; no network. One test db and one instance of the built app (make build unless
# FORGE_PREBUILT is set).
#
# Run from anywhere: bash tests/acceptance/us-48/run.sh

cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the app tests will fail"

unset STALE_AFTER_HOURS DEFAULT_SERVER PRICE_CACHE_SECONDS

if start_test_db; then
  start_app APP_URL "$DATABASE_URL" || true
fi

bun test --timeout 60000 ./tests/acceptance/us-48/history-gold.test.ts
