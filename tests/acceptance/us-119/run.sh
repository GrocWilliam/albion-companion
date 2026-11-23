#!/usr/bin/env bash
# Acceptance tests for #119: "Import slot, two-handed flag and numeric stats; filter items by slot".
# Criteria (slots.test.ts): typed keys on the 5 named items; values = STAT_FIELDS numeric subset on every item;
# itemvalue raw (T4_BAG has none in the fixture, T4_METALBAR "16" is used); enchanted override (T4_MAIN_SWORD@1 itempower); re-import identical; GET /api/items?slot= (head,
# mainhand+tier 4, q combination, invalid -> 400); Dockerfile COPY; docs mention stats.slot/twoHanded/values.
# "make test passes" is covered by us-8's toolchain test and CI. The Dockerfile is only read, never built.
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the HTTP tests will fail"
start_test_db || true
if [ -n "${DATABASE_URL:-}" ]; then
  make migrate >/dev/null 2>&1 || echo "make migrate failed"
  [ -f build/index.js ] && { start_app BASE_URL "$DATABASE_URL" || true; }
fi

bun test --timeout 60000 ./tests/acceptance/us-119/slots.test.ts
