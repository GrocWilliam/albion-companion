#!/usr/bin/env bash
# Acceptance tests for #151: "Check the contrast of every colour pair the components actually use".
# `bun test`; no server, browser or network (the criteria are about a pure function, source files and make unit).
#   color-pairs.test.ts  extractColorPairs cases, the source scan (contrast-usage.test.ts and an independent scan of
#                        src/**/*.svelte + src/app.html), contrast-pairs.ts, color-pairs.ts imports, make unit
cd "$(dirname "$0")/../../.." || exit 1
make deps || echo "make deps failed: the tests needing dependencies will fail"
exec bun test --timeout 600000 ./tests/acceptance/us-151/color-pairs.test.ts
