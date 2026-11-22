#!/usr/bin/env bash
# Acceptance tests for #86: "POST /api/craft/evaluate from the database, adding crafted items to the watchlist".
#
#   evaluate.test.ts           every endpoint criterion on CRAFT_URL (fewer than 30 evaluates: under the rate limit)
#   constants-missing.test.ts  empty game_constants -> 500 constants_missing (NOCONST_URL, own database)
#   game-constants.test.ts     getGameConstants(db, onDate) called directly on CONST_DB_URL
#   rate-limit.test.ts         31 evaluates: 30 x 200 then 429 rate_limited (RATE_URL, used by no other test)
#   toolchain.test.ts          make test passes from a clean checkout (takes minutes)
#
# Two throwaway PostgreSQL 16 databases (CRAFT_DB_URL, CONST_DB_URL); the apps run with PRICE_CACHE_SECONDS=0 and
# STALE_AFTER_HOURS=6 (the story's "API setup"). Run from anywhere: bash tests/acceptance/us-86/run.sh

cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the app tests will fail"

export PRICE_CACHE_SECONDS=0
export STALE_AFTER_HOURS=6
export DEFAULT_SERVER=europe

if start_test_db; then
  export CRAFT_DB_URL=$DATABASE_URL
  start_app CRAFT_URL "$CRAFT_DB_URL" || true
  start_app RATE_URL "$CRAFT_DB_URL" || true
fi
if start_test_db; then
  export CONST_DB_URL=$DATABASE_URL
  start_app NOCONST_URL "$CONST_DB_URL" || true
fi
unset DATABASE_URL

bun test --timeout 60000 \
  ./tests/acceptance/us-86/evaluate.test.ts \
  ./tests/acceptance/us-86/constants-missing.test.ts \
  ./tests/acceptance/us-86/game-constants.test.ts \
  ./tests/acceptance/us-86/rate-limit.test.ts \
  ./tests/acceptance/us-86/toolchain.test.ts
