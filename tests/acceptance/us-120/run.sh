#!/usr/bin/env bash
# Acceptance tests for #120: "Pure item power formula with its documented source".
#
# No server, browser or network. Criteria:
#  1. itemPower(4, 0, 1) = 700, itemPower(8, 3, 5) = 1500, itemPower(5, 2, 2) = 1020, itemPower(1, 0, 3) = 440,
#     itemPower(6, 4, 4) = 1360 (itemPower.test.ts).
#  2. The seven out-of-range calls each throw a RangeError (itemPower.test.ts).
#  3. src/lib/calc/itemPower.ts: no import from lib/server, imports nothing, no Date.now, no new Date( (itemPower.test.ts).
#  4. docs/game-constants.md: the wiki URL, the quality bonuses 0/20/40/60/100 in the Item power section, the new
#     sentence, and the old sentence gone (docs.test.ts).
#  5. make test passes from a clean checkout (toolchain.test.ts, takes minutes).
#
#   itemPower.test.ts  criteria 1-3
#   docs.test.ts       criterion 4
#   toolchain.test.ts  criterion 5
#
# Run from anywhere: bash tests/acceptance/us-120/run.sh

cd "$(dirname "$0")/../../.." || exit 1

exec bun test --timeout 60000 \
  ./tests/acceptance/us-120/itemPower.test.ts \
  ./tests/acceptance/us-120/docs.test.ts \
  ./tests/acceptance/us-120/toolchain.test.ts
