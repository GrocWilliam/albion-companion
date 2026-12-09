#!/usr/bin/env bash
# Acceptance tests for #183: "Document deployment on Railway (docs/railway.md)".
#
# Documentation only. docs.test.ts reads docs/railway.md, README.md, docs/architecture.md and docs/operations.md:
# no app start, no build, no network, no Railway account, no git command (CI checks out only the story branch).
# Criteria:
#  1. docs/railway.md holds the seven ## headings, in order, each once.
#  2. It contains /health, $PORT, Dockerfile and railway logs; each section has content and no TODO/TBD placeholder.
#  3. Every variable of the configuration tables (architecture.md, operations.md) is named in backticks.
#  4. The Variables table has the story's header; the test-only variables are listed as "never set".
#  5. README.md links to docs/railway.md.
#
# Run from anywhere: bash tests/acceptance/us-183/run.sh

cd "$(dirname "$0")/../../.." || exit 1

exec bun test --timeout 60000 ./tests/acceptance/us-183/docs.test.ts
