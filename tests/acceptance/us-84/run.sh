#!/usr/bin/env bash
# Acceptance tests for #84: crafting chain (buy or craft intermediates, recursively) in evaluateCraft.
# Pure function called directly: no server, database, browser or network, nothing to build.
#   craft-chain.test.ts  every criterion of the chain
#   toolchain.test.ts    make test passes from a clean checkout (takes minutes)
cd "$(dirname "$0")/../../.." || exit 1

exec bun test \
  ./tests/acceptance/us-84/craft-chain.test.ts \
  ./tests/acceptance/us-84/toolchain.test.ts
