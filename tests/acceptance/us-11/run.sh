#!/usr/bin/env bash
# Acceptance tests for #11: "Serve the item sheet at GET /api/items/:id".
# `bun test`: a migrated test database, the built app on a free port (BASE_URL), the fixture imported by the tests.
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the HTTP tests will fail"
start_test_db || true
if [ -n "${DATABASE_URL:-}" ]; then
  make migrate >/dev/null 2>&1 || echo "make migrate failed"
  [ -f build/index.js ] && { start_app BASE_URL "$DATABASE_URL" || true; }
fi

bun test ./tests/acceptance/us-11/sheet.test.ts
