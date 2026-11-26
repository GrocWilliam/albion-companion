#!/usr/bin/env bash
# Acceptance tests for #158: backup and restore scripts (scripts/backup.sh, scripts/restore.sh).
# backup.test.ts: both scripts against throwaway PostgreSQL 16 databases (bun scripts/test-db.ts serve); no network.
# unit.test.ts: executable bits, set -euo pipefail, scripts/backup.test.ts passes, CLAUDE.md scripts line.
cd "$(dirname "$0")/../../.." || exit 1
make deps || echo "make deps failed"
bun test --timeout 120000 ./tests/acceptance/us-158/backup.test.ts ./tests/acceptance/us-158/unit.test.ts
