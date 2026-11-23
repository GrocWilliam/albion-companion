#!/usr/bin/env bash
# Acceptance tests for #103: "Serve city price gaps at GET /api/prices/gaps".
#
#   gaps.test.ts              endpoint criteria on APP_URL (PRICE_CACHE_SECONDS=0, STALE_AFTER_HOURS=6)
#   cache.test.ts             PRICE_CACHE_SECONDS=120 app (CACHE_URL), same database
#   constants-missing.test.ts missing market_tax_standard -> 500 (NOCONST_URL, own database)
#   constants-move.test.ts    getGameConstants from shell/ and crafting/ paths agree
#   toolchain.test.ts         make test from a clean checkout (takes minutes)
# The frozen us-81, us-82, us-86 and us-89 are run by CI on their own and by make test's checks.

cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed"
build_app || echo "make build failed: the app tests will fail"

export STALE_AFTER_HOURS=6
export DEFAULT_SERVER=europe

if start_test_db; then
  export GAPS_DB_URL=$DATABASE_URL
  PRICE_CACHE_SECONDS=0 start_app APP_URL "$GAPS_DB_URL" || true
  PRICE_CACHE_SECONDS=120 start_app CACHE_URL "$GAPS_DB_URL" || true
fi
if start_test_db; then
  export CONST_DB_URL=$DATABASE_URL
  PRICE_CACHE_SECONDS=0 start_app NOCONST_URL "$CONST_DB_URL" || true
fi
if start_test_db; then
  export MOVE_DB_URL=$DATABASE_URL
fi
unset DATABASE_URL

bun test --timeout 60000 \
  ./tests/acceptance/us-103/gaps.test.ts \
  ./tests/acceptance/us-103/cache.test.ts \
  ./tests/acceptance/us-103/constants-missing.test.ts \
  ./tests/acceptance/us-103/constants-move.test.ts \
  ./tests/acceptance/us-103/toolchain.test.ts
