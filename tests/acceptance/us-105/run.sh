#!/usr/bin/env bash
# Acceptance tests for #105: "Rank a category's crafts at GET /api/craft/ranking".
#
#   ranking.test.ts           endpoint criteria on RANK_URL (PRICE_CACHE_SECONDS=0, STALE_AFTER_HOURS=6, RANK_DB_URL)
#   cache.test.ts             PRICE_CACHE_SECONDS=120 app (CACHE_URL, own database CACHE_DB_URL)
#   constants-missing.test.ts rrr_base removed -> 500 constants_missing (NOCONST_URL, own database)
#   statements.test.ts        rankCrafts called directly with a statement-counting client (STMT_DB_URL, no app)
#   frozen.test.ts            us-81 to us-89 unchanged (CI runs their run.sh itself)
#   toolchain.test.ts         make test from a clean checkout (takes minutes)
# The story's "given" (imported fixture dumps + Martlock prices) is in given.ts.

cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed"
build_app || echo "make build failed: the app tests will fail"

export STALE_AFTER_HOURS=6
export DEFAULT_SERVER=europe

if start_test_db; then
  export RANK_DB_URL=$DATABASE_URL
  PRICE_CACHE_SECONDS=0 start_app RANK_URL "$RANK_DB_URL" || true
fi
if start_test_db; then
  export CACHE_DB_URL=$DATABASE_URL
  PRICE_CACHE_SECONDS=120 start_app CACHE_URL "$CACHE_DB_URL" || true
fi
if start_test_db; then
  export NOCONST_DB_URL=$DATABASE_URL
  PRICE_CACHE_SECONDS=0 start_app NOCONST_URL "$NOCONST_DB_URL" || true
fi
if start_test_db; then
  export STMT_DB_URL=$DATABASE_URL
fi
unset DATABASE_URL
# rankCrafts imported by statements.test.ts reads config from this process's env: no cache, so each run is a miss.
export PRICE_CACHE_SECONDS=0

bun test --timeout 60000 \
  ./tests/acceptance/us-105/ranking.test.ts \
  ./tests/acceptance/us-105/cache.test.ts \
  ./tests/acceptance/us-105/constants-missing.test.ts \
  ./tests/acceptance/us-105/statements.test.ts \
  ./tests/acceptance/us-105/frozen.test.ts \
  ./tests/acceptance/us-105/toolchain.test.ts
