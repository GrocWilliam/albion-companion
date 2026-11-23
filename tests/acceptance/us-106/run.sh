#!/usr/bin/env bash
# Acceptance tests for #106: "Add the ranking load test to make test".
#   seed.test.ts       seedRanking() on a migrated db with the fixture import
#   ranking.test.ts    GET /api/craft/ranking over the seeded db (own db and app, started by the test)
#   load.test.ts       bun scripts/load-ranking.ts: exit 0 with p50/p95 < 300, exit 1 with LOAD_P95_LIMIT_MS=0
#   makefile.test.ts   make -n test / make -n load
#   toolchain.test.ts  make test from a clean checkout (takes minutes)

cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed"
build_app || echo "make build failed: the app tests will fail"
unset DATABASE_URL

bun test --timeout 120000 \
  ./tests/acceptance/us-106/seed.test.ts \
  ./tests/acceptance/us-106/ranking.test.ts \
  ./tests/acceptance/us-106/load.test.ts \
  ./tests/acceptance/us-106/makefile.test.ts \
  ./tests/acceptance/us-106/toolchain.test.ts
