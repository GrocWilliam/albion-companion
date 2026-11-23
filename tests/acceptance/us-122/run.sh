#!/usr/bin/env bash
# Acceptance tests for #122: "Builds API: save a build and read it back by slug".
#
#   builds-api.test.ts  Duelist POST -> 201 {slug} + GET round trip (name, server, ISO createdAt, slots); no
#                       PUT/PATCH/DELETE; two posts -> two slugs; name trimmed; 60-char name ok; invalid_body cases;
#                       unknown_item; slot_mismatch; two_handed_conflict; claymore alone 201; watchlist normal rows;
#                       high stays high; 404 build_not_found (unknown, malformed)
#   rate-limit.test.ts  31 POSTs from 127.0.0.1: 30 x 201 then 429 rate_limited; 127.0.0.2 still 201; limit before
#                       body validation (own app instance)
#
# "make test passes" is covered by us-8's toolchain test and CI.
# Two instances of the built app share one imported test database: BUILDS_URL and RATE_URL.
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the app tests will fail"

if start_test_db; then
  start_app BUILDS_URL "$DATABASE_URL" || true
  start_app RATE_URL "$DATABASE_URL" || true
fi

bun test --timeout 60000 ./tests/acceptance/us-122/builds-api.test.ts ./tests/acceptance/us-122/rate-limit.test.ts
