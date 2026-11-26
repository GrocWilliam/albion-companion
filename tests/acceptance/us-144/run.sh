#!/usr/bin/env bash
# Acceptance tests for #144: axe, keyboard and motion helpers in tests/support/ (browser pages from setContent, no
# server, no network). Criteria: axe-core devDependency/lock/install; runAxe (image-alt, clean page, AA-only contrast,
# source rules); tabWalk; hasEmberFocusRing; inVisualOrder; longMotions; tests/support never imports tests/acceptance.
cd "$(dirname "$0")/../../.." || exit 1
[ -f node_modules/axe-core/axe.min.js ] || npm ci --no-audit --no-fund >/dev/null 2>&1
exec bun test --timeout 60000 ./tests/acceptance/us-144/helpers.test.ts
