#!/usr/bin/env bash
# Acceptance tests for #107: the Forge ranking page /<lang>/craft/ranking.
#
#   page.test.ts       HTTP criteria (RANKP_URL: PRICE_CACHE_SECONDS=0, STALE_AFTER_HOURS=6, RANKP_DB_URL)
#   errors.test.ts     unreachable database (NODB_URL), missing craft constant (NOCONST_URL, own database)
#   browser.test.ts    the two (browser) criteria
#   docs.test.ts       make i18n, craft_ranking_ keys, docs/ui.md
#   toolchain.test.ts  make test from a clean checkout (takes minutes)
# The "given" (imported fixture dumps + Martlock bag prices) is tests/acceptance/us-105/given.ts.

cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed"
build_app || echo "make build failed: the app tests will fail"

export STALE_AFTER_HOURS=6
export DEFAULT_SERVER=europe

if start_test_db; then
  export RANKP_DB_URL=$DATABASE_URL
  PRICE_CACHE_SECONDS=0 start_app RANKP_URL "$RANKP_DB_URL" || true
fi
if start_test_db; then
  export NOCONST_DB_URL=$DATABASE_URL
  PRICE_CACHE_SECONDS=0 start_app NOCONST_URL "$NOCONST_DB_URL" || true
fi
# Nothing listens on port 9: the database is unreachable.
start_app NODB_URL "postgres://postgres@127.0.0.1:9/none" || true
unset DATABASE_URL

bun test --timeout 60000 \
  ./tests/acceptance/us-107/page.test.ts \
  ./tests/acceptance/us-107/errors.test.ts \
  ./tests/acceptance/us-107/browser.test.ts \
  ./tests/acceptance/us-107/docs.test.ts \
  ./tests/acceptance/us-107/toolchain.test.ts
