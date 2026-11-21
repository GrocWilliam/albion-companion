#!/usr/bin/env bash
# Acceptance tests for #43: "Collector: AODP client with retry and backoff, gold prices and the pass record".
# gold.test.ts runs build/collector against the fake AODP (tests/acceptance/support/aodp.ts, fixtures in
# tests/fixtures/aodp/) and a migrated test database. No network.
# Run from anywhere: bash tests/acceptance/us-43/run.sh

cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the collector tests will fail"
start_test_db || true

bun test --timeout 60000 ./tests/acceptance/us-43/gold.test.ts
