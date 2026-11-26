#!/usr/bin/env bash
# Acceptance tests for #143: "Add the e2e seed: fake AODP in tests/support, seedE2e and the page list".
#
#   fake-aodp.test.ts          aodp.ts re-exports tests/support/fake-aodp.ts; tests/support + tests/e2e never import
#                              tests/acceptance
#   seed.test.ts               seedE2e on a fresh migrated db (after make build): result, snapshots, crafting prices,
#                              history/gold/data_runs, builds, sheet cost, gaps, ranking, Forge profit, PAGES under
#                              /en and /fr, fixtures untouched and temp dir removed
#   missing-collector.test.ts  seedE2e without build/collector rejects naming build/collector and make build
#   frozen.test.ts             the frozen us-43 to us-48 acceptance tests still pass (takes minutes)
#
# No network: the collector only talks to the fake AODP on 127.0.0.1. No Docker.
# Run from anywhere: bash tests/acceptance/us-143/run.sh

cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the seed tests will fail"
# The frozen run.sh scripts reuse this build.
export FORGE_PREBUILT=1

bun test --timeout 60000 \
  ./tests/acceptance/us-143/fake-aodp.test.ts \
  ./tests/acceptance/us-143/seed.test.ts \
  ./tests/acceptance/us-143/missing-collector.test.ts \
  ./tests/acceptance/us-143/frozen.test.ts
