#!/usr/bin/env bash
# Acceptance tests for #5: "Add the theme tokens, fonts and shared UI components".
# `bun test`; no server or browser (the criteria are about functions, files and make test, which runs in a clean temp copy).
#   ui.test.ts  contrastRatio, contrast-pairs, tokens.ts, app.css, font dependencies, make test
cd "$(dirname "$0")/../../.." || exit 1
make deps || echo "make deps failed: the tests needing dependencies will fail"
exec bun test ./tests/acceptance/us-5/ui.test.ts
