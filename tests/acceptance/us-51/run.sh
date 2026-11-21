#!/usr/bin/env bash
# Acceptance tests for #51: "Show the city price table and Track/Untrack on the item sheet".
#   item-prices.test.ts         HTTP: 8 rows/order/format/ages, no data (en/fr), quality, stale with AODP down, server cookie
#   item-sheet-browser.test.ts  (browser) stale icon, quality selector URL, language switch, Track/Untrack
# Snapshots are seeded with SQL; the app runs with PRICE_CACHE_SECONDS=0 and STALE_AFTER_HOURS=6; no network.
# "AODP down" = nothing but the app and the db running (no collector, no fake AODP), started directly, not in a container.
# Also: make i18n and us-14 must keep passing.
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the app tests will fail"

unset DEFAULT_SERVER
if start_test_db; then
  make migrate >/dev/null 2>&1 || echo "make migrate failed"
  PRICE_CACHE_SECONDS=0 STALE_AFTER_HOURS=6 start_app BASE_URL "$DATABASE_URL" || true
fi

bun test --timeout 60000 ./tests/acceptance/us-51/item-prices.test.ts ./tests/acceptance/us-51/item-sheet-browser.test.ts
rc=$?
make i18n || rc=1
bash tests/acceptance/us-14/run.sh || rc=1
exit $rc
