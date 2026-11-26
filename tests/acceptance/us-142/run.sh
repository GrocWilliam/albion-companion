#!/usr/bin/env bash
# Acceptance tests for #142: "Document the v1 polish architecture in docs/architecture.md and docs/ui.md".
#
# Documentation only: docs.test.ts reads docs/architecture.md, docs/ui.md and CLAUDE.md (no server, browser or
# network). frozen.test.ts runs the frozen docs checks of earlier stories (us-2, us-3, us-40, us-81, us-102, us-117)
# in child processes. Criteria:
#  1. docs/architecture.md: Shape and layout has the five new lines, a tests/support/ line with "app and browser
#     helpers for e2e", and exactly one tests/acceptance/support/ line naming the shared helpers (not frozen; may
#     re-export tests/support).
#  2. docs/architecture.md: Dependency rules has the five new bullets verbatim.
#  3. docs/architecture.md: Configuration has the BACKUP_ENABLED and BACKUP_DIR rows.
#  4. docs/architecture.md: Deployment has the new compose line (old "(web, collector, postgres)" gone) and the backup
#     loop bullet.
#  5. docs/architecture.md: Testing has the four new bullets; the earlier Testing lines of us-3 and us-102 still hold.
#  6. docs/ui.md: Shared components (PageHeading, ornaments, CC0, aria-hidden), Rules (reduced motion, Escape),
#     Screen states (market-error, compare-empty), Test ids (market-error, compare-empty).
#  7. CLAUDE.md still links docs/architecture.md and docs/ui.md.
#  8. The frozen docs checks of us-2, us-3, us-40, us-81, us-102 and us-117 still pass.
#
# Run from anywhere: bash tests/acceptance/us-142/run.sh

cd "$(dirname "$0")/../../.." || exit 1

exec bun test --timeout 60000 ./tests/acceptance/us-142/docs.test.ts ./tests/acceptance/us-142/frozen.test.ts
