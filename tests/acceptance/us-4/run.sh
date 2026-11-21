#!/usr/bin/env bash
# Acceptance tests for #4: "Add the database schema, migrations, test database helper and /health".
#
# Tests run with `bun test`. Databases come from `bun scripts/test-db.ts serve` (PostgreSQL 16 from PATH); the app is
# the built one (`make build` unless FORGE_PREBUILT is set), started twice through the shared shell helpers of
# tests/acceptance/support/stack.sh:
#   APP_URL       with the DATABASE_URL of a running test db
#   DOWN_APP_URL  with a DATABASE_URL pointing to a free port where nothing listens
# The container's /health check is covered by starting the server directly (no Docker in CI).
#
#   schema.test.ts     make migrate (empty db, second run) and the CHECK / foreign-key constraints
#   test-db.test.ts    bun scripts/test-db.ts serve: first line, connections, SIGTERM
#   health.test.ts     GET /health 200 ok / 503 down
#   toolchain.test.ts  package.json has no embedded-postgres / PGlite; make test on a clean checkout
#
# Run from anywhere: bash tests/acceptance/us-4/run.sh

cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the /health tests will fail"

# The app instances only; the db tests start their own databases. A failed start leaves the URL unset, and the
# tests that need it report it.
if start_test_db; then
  start_app APP_URL "$DATABASE_URL" || true
fi
start_app DOWN_APP_URL "postgres://postgres@localhost:$(free_port)/postgres" || true

bun test \
  ./tests/acceptance/us-4/test-db.test.ts \
  ./tests/acceptance/us-4/schema.test.ts \
  ./tests/acceptance/us-4/health.test.ts \
  ./tests/acceptance/us-4/toolchain.test.ts
