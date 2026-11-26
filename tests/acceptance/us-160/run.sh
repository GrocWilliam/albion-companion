#!/usr/bin/env bash
# Acceptance tests for #160: "Write the production runbook docs/operations.md".
#
# Documentation only: operations.test.ts reads docs/operations.md, docs/architecture.md and CLAUDE.md (no server,
# database, browser or network). Criteria:
#  1. docs/operations.md: its ## headings are exactly the seven sections, in order.
#  2. It contains docker compose up -d, START_POSTGRES, pgdata and backups.
#  3. ## Environment variables names every variable of the architecture.md configuration table (incl. BACKUP_ENABLED, BACKUP_DIR).
#  4. ## First import contains DUMPS_DIR, ao-bin-dumps, --if-empty and bun importer/index.ts.
#  5. ## Updating game constants after a patch contains importer/game-constants.json, importer/city-bonuses.json,
#     effective_from and docs/game-constants.md.
#  6. ## Backup and restore contains 04:00 UTC, scripts/backup.sh, scripts/restore.sh, BACKUP_DIR, albion-YYYY-MM-DD.dump and 7.
#  7. ## Logs and health contains /health, /api/health, lastImportAt, lastCollectorPassAt and staleAfterHours.
#  8. ## AODP quotas contains 180, 300, AODP_MAX_RPM, 120, AODP_MAX_PER_5MIN and 250.
#  9. Every backticked repo path starting with scripts/, importer/, docker/ or docs/ exists.
# 10. CLAUDE.md links docs/operations.md.
#
# Run from anywhere: bash tests/acceptance/us-160/run.sh

cd "$(dirname "$0")/../../.." || exit 1

exec bun test --timeout 60000 ./tests/acceptance/us-160/operations.test.ts
