#!/usr/bin/env bash
# Acceptance tests for #121: "Pure build calculations: item power, stats, cost and comparison".
# No server, browser or network. build.test.ts covers the functions and the source rules; toolchain.test.ts runs make test.
# Run from anywhere: bash tests/acceptance/us-121/run.sh

cd "$(dirname "$0")/../../.." || exit 1

exec bun test --timeout 60000 \
  ./tests/acceptance/us-121/build.test.ts \
  ./tests/acceptance/us-121/toolchain.test.ts
