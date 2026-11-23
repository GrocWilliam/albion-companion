#!/usr/bin/env bash
# Acceptance tests for #117: "Document the builds architecture and the Armory screens".
#
# Documentation only: docs.test.ts reads docs/architecture.md, docs/ui.md and CLAUDE.md (no server, browser or
# network). It also runs the us-81 docs test in a child process, because that frozen test pins the lib/calc bullet this
# story changes. Criteria:
#  1. docs/architecture.md: Shape and layout has the six builds lines and keeps the lib/calc/ pure-modules line.
#  2. docs/architecture.md: Dependency rules has the new lib/calc bullet, the watchlist bullet naming updateWatchlist or
#     watchMissing, and the three builds bullets word for word.
#  3. docs/architecture.md: the old watchlist bullet is gone.
#  4. docs/architecture.md: one builds data-model row (slug, slots) and the items row (slot, twoHanded, values).
#  5. docs/architecture.md: Interfaces has the POST /api/builds bullet, the /<lang>/builds/compare bullet and
#     craftable=1 with slot=<slot>.
#  6. docs/architecture.md: Deployment names src/lib/calc/buildFields.ts.
#  7. docs/ui.md: Test ids lists every Armory id and every compare id, and keeps builds-coming-soon (retired).
#  8. docs/ui.md: Pages has the three builds rows (builds in Spec) and the combined row is gone.
#  9. docs/ui.md: an "## Armory (builds)" section with the slot order, search params, sheet, compare table and states.
# 10. CLAUDE.md: the builds layout bullet.
# 11. tests/acceptance/us-81: its docs test passes after the update.
#
# Run from anywhere: bash tests/acceptance/us-117/run.sh

cd "$(dirname "$0")/../../.." || exit 1

exec bun test --timeout 60000 ./tests/acceptance/us-117/docs.test.ts
