#!/usr/bin/env bash
# Acceptance tests for #45: "Collector: priorities, pass loop, rate limits and retention".
# loop.test.ts imports the fixture dumps into a migrated test database, then runs build/collector against the fake
# AODP (tests/acceptance/support/aodp.ts, fixtures in tests/fixtures/aodp/). No network, no Docker.
# The rate-limit test runs the collector for 10 real seconds; the retention test's expectation depends on whether it
# runs before or after 03:00 UTC (the collector clock starts at the real time).
# Run from anywhere: bash tests/acceptance/us-45/run.sh

cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the collector tests will fail"
start_test_db || true

bun test --timeout 60000 ./tests/acceptance/us-45/loop.test.ts
