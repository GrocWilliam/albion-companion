#!/usr/bin/env bash
# Acceptance tests for #82: "Load checked game constants and city bonuses on every importer run".
# One migrated PostgreSQL 16 (DATABASE_URL), the importer through `make import` and `bun importer/index.ts --if-empty`,
# the built app for GET /en/about (BASE_URL). Files and docs are read from the repository. No network.
#   constants.test.ts  files, loading, idempotence, --if-empty, About page, docs
#   toolchain.test.ts  make test on a clean checkout
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed"
build_app || echo "make build failed: the About test will fail"
start_test_db || true
if [ -n "${DATABASE_URL:-}" ]; then
  make migrate >/dev/null 2>&1 || echo "make migrate failed"
  [ -f build/index.js ] && { start_app BASE_URL "$DATABASE_URL" || true; }
fi

bun test --timeout 60000 ./tests/acceptance/us-82/constants.test.ts ./tests/acceptance/us-82/toolchain.test.ts
