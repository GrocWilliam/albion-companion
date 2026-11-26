#!/usr/bin/env bash
# Restores a dump made by scripts/backup.sh into $DATABASE_URL.
set -euo pipefail

if [ "$#" -ne 1 ] || [ ! -f "$1" ]; then
  echo 'usage: scripts/restore.sh <file> (DATABASE_URL names the target database)' >&2
  exit 2
fi

if command -v pg_restore >/dev/null 2>&1; then
  pg_restore_bin=pg_restore
elif [ -n "${PG_BIN:-}" ] && [ -x "$PG_BIN/pg_restore" ]; then
  pg_restore_bin="$PG_BIN/pg_restore"
else
  echo 'restore.sh: pg_restore not found in PATH or PG_BIN' >&2
  exit 1
fi

exec "$pg_restore_bin" --clean --if-exists --no-owner --no-acl --single-transaction -d "${DATABASE_URL:?DATABASE_URL is not set}" "$1"
