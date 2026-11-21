#!/usr/bin/env bash
# Acceptance tests for #14: "Build the item sheet page and record recently viewed items".
# `bun test`: a migrated test database, the built app on a free port (BASE_URL), the fixture imported by the tests,
# HTTP reads of the server-rendered sheet and a browser for the (browser) criteria. Builds unless FORGE_PREBUILT is set.
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the HTTP tests will fail"
start_test_db || true
if [ -n "${DATABASE_URL:-}" ]; then
  make migrate >/dev/null 2>&1 || echo "make migrate failed"
  [ -f build/index.js ] && { start_app BASE_URL "$DATABASE_URL" || true; }
fi

bun test --timeout 30000 ./tests/acceptance/us-14/item-sheet.test.ts
