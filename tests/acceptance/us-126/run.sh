#!/usr/bin/env bash
# Acceptance tests for #126: "Save and share a build; open a saved build by its link".
#
#   save.test.ts          HTTP on the imported fixture: POST ?/save (303 to /en/builds/<slug>?saved=1, slots and name
#                         through GET /api/builds/<slug>, watchlist rows normal, cookie server=east, empty name -> 400
#                         with the invalid-body message and filled slots, 30 saves then 429 with the rate-limit message,
#                         shared with POST /api/builds); the saved page (200, name, item names and qualities, item power
#                         730, stat rows = sheet API, share link, edit link, unknown slug 404 themed, no db -> builds-error).
#   save.browser.test.ts  (browser) type the name, click Save and share, land on the saved page, listed in /en/builds.
#
# Error texts are found by key among the builds_* catalog: the invalid-body key must contain "invalid", the rate-limit
# key "rate" or "limit", and no other builds_* key may contain those words. "make test passes" is covered by us-8/CI.
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

export PRICE_CACHE_SECONDS=0
export STALE_AFTER_HOURS=6
make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the app tests will fail"

if start_test_db; then
  start_app SAVE_URL "$DATABASE_URL" || true
fi
start_app NODB_URL "postgres://nobody:nobody@127.0.0.1:$(free_port)/none" || true

bun test --timeout 60000 ./tests/acceptance/us-126/save.test.ts ./tests/acceptance/us-126/save.browser.test.ts
