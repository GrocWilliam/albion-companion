#!/usr/bin/env bash
# Acceptance tests for #156: "Test the craft evaluation journey end to end".
#
#   journey.test.ts   the journey of docs/prd.md journey 3 in a browser (1280x800, EN) on a seedE2e database and the
#                     built app: form -> URL, profit/margin/tree; toggle T4_LEATHER -> resources and shopping list with
#                     one cheapest label per row; profit equals POST /api/craft/evaluate and the leather node costs its
#                     recipe; the URL reopened in a new context; constants version = About; FR switch. It also checks
#                     that tests/e2e/journey-craft.e2e.test.ts exists, only names 127.0.0.1 and passes.
#
# No network (fake AODP on 127.0.0.1, seeded by seedE2e). No Docker.
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the tests will fail"
export FORGE_PREBUILT=1

bun test --timeout 60000 ./tests/acceptance/us-156/journey.test.ts
