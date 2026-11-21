#!/usr/bin/env bash
# Acceptance tests for #42: "Create the Go collector module, its limiter and its build and test steps".
#
#   build.test.ts      make build in a clean checkout: build/collector executable; without collector/go.mod: none
#   go.test.ts         make go (limit package result line, database stopped), gofmt, go.mod / go.sum contents
#   collector.test.ts  build/collector: JSON logs and exit 0 with COLLECTOR_ONCE=1, config errors (exit 1),
#                      closed database port (exit 1), SIGTERM (exit 0)
#   package.test.ts    package.json gains no dependency
#   toolchain.test.ts  make test in a clean checkout
#
# collector.test.ts runs the built binary of the working tree (make build unless FORGE_PREBUILT is set) against a
# migrated test database from `bun scripts/test-db.ts serve`. No network.
#
# Run from anywhere: bash tests/acceptance/us-42/run.sh

cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the collector tests will fail"
start_test_db || true

bun test \
  ./tests/acceptance/us-42/package.test.ts \
  ./tests/acceptance/us-42/go.test.ts \
  ./tests/acceptance/us-42/collector.test.ts \
  ./tests/acceptance/us-42/build.test.ts \
  ./tests/acceptance/us-42/toolchain.test.ts
