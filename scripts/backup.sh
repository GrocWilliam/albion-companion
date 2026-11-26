#!/usr/bin/env bash
# One backup run: pg_dump -Fc of $DATABASE_URL into $BACKUP_DIR/albion-YYYY-MM-DD.dump (UTC), keeping the 7 newest.
set -euo pipefail

tmp=''
fail() {
  [ -z "$tmp" ] || rm -f "$tmp"
  printf 'backup.sh: %s\n' "$(printf '%s' "$1" | tr '\n' ' ')" >&2
  exit 1
}

[ -n "${DATABASE_URL:-}" ] || fail 'DATABASE_URL is not set'
dir="${BACKUP_DIR:-/var/lib/postgresql/backups}"

if command -v pg_dump >/dev/null 2>&1; then
  pg_dump_bin=pg_dump
elif [ -n "${PG_BIN:-}" ] && [ -x "$PG_BIN/pg_dump" ]; then
  pg_dump_bin="$PG_BIN/pg_dump"
else
  fail 'pg_dump not found in PATH or PG_BIN'
fi

mkdir -p "$dir" || fail "cannot create $dir"
day="$(date -u +%Y-%m-%d)"
tmp="$dir/.albion-$day.dump.tmp"
final="$dir/albion-$day.dump"

if ! err="$("$pg_dump_bin" -Fc -f "$tmp" "$DATABASE_URL" 2>&1)"; then
  fail "pg_dump failed: $err"
fi
mv -f "$tmp" "$final" || fail "cannot write $final"
tmp=''

# Keep the 7 newest dumps (file names sort by date); other files are left alone.
find "$dir" -maxdepth 1 -type f -name 'albion-*.dump' | sort -r | tail -n +8 | while IFS= read -r old; do
  rm -f "$old"
done

printf '%s\n' "$final"
