#!/usr/bin/env bash
# Acceptance tests for #81: "Document the crafting architecture in docs/architecture.md".
#
# Documentation only: the checks read docs/architecture.md and run make test on a clean copy of the checkout. No server,
# browser or network. Criteria:
#  1. Shape and layout: lib/server/<module>/ line lists crafting; lib/server/crafting/ names its four files and
#     functions; lib/calc/ line is the new one (old text gone); importer and docs/game-constants.md entries listed.
#  2. Dependency rules: the three new bullets, word for word; the game_constants sentence names city-bonuses.json
#     and "on every run".
#  3. Data model: the game_constants row is replaced (city_bonus keys, value-in-force sentence, one row); the item
#     value paragraph sits after the Locations paragraph and contains the quality/variant sentence.
#  4. Interfaces: the crafting endpoint bullet, the craftable=1 bullet and the importer bullet.
#  5. Other sections kept: the UI prefix line, ## Data model and ## Deployment.
#  6. make test passes from a clean checkout (toolchain.test.ts, takes minutes).
#
#   docs.test.ts       criteria 1-5
#   toolchain.test.ts  criterion 6
#
# Run from anywhere: bash tests/acceptance/us-81/run.sh

cd "$(dirname "$0")/../../.." || exit 1

exec bun test \
  ./tests/acceptance/us-81/docs.test.ts \
  ./tests/acceptance/us-81/toolchain.test.ts
