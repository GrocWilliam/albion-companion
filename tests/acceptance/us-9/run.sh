#!/usr/bin/env bash
# Acceptance tests for #9: "Write the importer CLI that loads items, recipes, locations and constants".
#
# Tests run with `bun test`. One migrated PostgreSQL 16 database from `bun scripts/test-db.ts serve` (DATABASE_URL);
# each test empties its tables first. The importer is run through `make import` (the CLI), on the committed dump
# fixture or on temp copies of it. No server, browser, network or build.
#
#   import.test.ts     the criteria on the CLI, the tables it fills, idempotence, unreadable dumps, missing FR-FR
#   toolchain.test.ts  make test on a clean checkout
#
# Run from anywhere: bash tests/acceptance/us-9/run.sh

cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"

# A failed start leaves DATABASE_URL unset; the tests report it.
start_test_db || true

bun test \
  ./tests/acceptance/us-9/import.test.ts \
  ./tests/acceptance/us-9/toolchain.test.ts
