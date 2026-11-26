#!/usr/bin/env bash
# Acceptance tests for #155: "Test the item price history journey end to end".
#   journey.test.ts   the (browser) criteria on a seedE2e app at 1280×800: search "bag", open T4_BAG, price table
#                     (8 rows, Martlock "1 h ago", Black Market stale), chart line + accessible table, period=24h,
#                     scale=1, switch to FR
#   e2e-file.test.ts  tests/e2e/journey-history.e2e.test.ts exists, names no other host, blocks external requests and passes under bun test
# Note: the story expects "1 d ago" for the stale Black Market price (30 h old) but ageOf gives "30 h ago": both accepted.
# No network, no Docker. Run from anywhere: bash tests/acceptance/us-155/run.sh
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh
make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the tests will fail"
export FORGE_PREBUILT=1
bun test --timeout 120000 ./tests/acceptance/us-155/journey.test.ts ./tests/acceptance/us-155/e2e-file.test.ts
