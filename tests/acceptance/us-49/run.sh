#!/usr/bin/env bash
# Acceptance tests for #49: "Read and edit the watchlist at GET/PUT /api/watchlist".
#
#   rate-limiter.test.ts  rateLimiter(3, 1000): true, true, true, false; other key; allowed again after 1 s
#   watchlist.test.ts     GET empty / lang fr / lang de; PUT add (normal, 8 locations, 8 rows, GET same), priority
#                         high stays, low -> high, remove, unknown_item (nothing written), invalid_body cases
#   rate-limit.test.ts    31 PUTs: 30 x 200 then 429 rate_limited; GET never limited (own app instance)
#
# Two instances of the built app share one imported test database: WATCH_URL (functional tests, fewer than 30
# PUTs) and RATE_URL (only the rate-limit test). Run from anywhere: bash tests/acceptance/us-49/run.sh

cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the app tests will fail"

if start_test_db; then
  start_app WATCH_URL "$DATABASE_URL" || true
  start_app RATE_URL "$DATABASE_URL" || true
fi

bun test --timeout 60000 ./tests/acceptance/us-49/rate-limiter.test.ts ./tests/acceptance/us-49/watchlist.test.ts ./tests/acceptance/us-49/rate-limit.test.ts
