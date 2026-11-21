#!/usr/bin/env bash
# Acceptance tests for #50: "Show the watchlist panel and Track buttons on the market page".
#   watchlist-panel.test.ts  (browser) empty state en/fr, Track flow, remove, name link
#   actions.test.ts          no-JS POST ?/track and ?/untrack (303, 400 unknown item) and the i18n/us-13/us-7 criteria
#   rate-limit.test.ts       30 actions then a 429 with the translated message (own app instance)
# Messages: the tests find the new texts in the catalogs by key (market_*watchlist*empty*, *rate*|*limit*, *unknown*).
# The apps are started directly (`bun build/index.js`), not through a container.
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the app tests will fail"

if start_test_db; then
  make migrate >/dev/null 2>&1 || echo "make migrate failed"
  start_app BASE_URL "$DATABASE_URL" || true
  start_app RATE_URL "$DATABASE_URL" || true
fi

bun test --timeout 60000 ./tests/acceptance/us-50/watchlist-panel.test.ts ./tests/acceptance/us-50/actions.test.ts ./tests/acceptance/us-50/rate-limit.test.ts
rc=$?
make i18n || rc=1
bash tests/acceptance/us-13/run.sh || rc=1
bash tests/acceptance/us-7/run.sh || rc=1
exit $rc
