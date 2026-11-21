#!/usr/bin/env bash
# Go steps of `make test`, run only when collector/go.mod exists. Go comes from the CI image's PATH.
# Starts a throwaway migrated PostgreSQL (scripts/test-db.ts serve) and gives it to the tests as TEST_DATABASE_URL.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

log=$(mktemp)
bun scripts/test-db.ts serve >"$log" 2>&1 &
db_pid=$!
cleanup() {
  kill -TERM "$db_pid" 2>/dev/null || true
  wait "$db_pid" 2>/dev/null || true
  rm -f "$log"
}
trap cleanup EXIT

url=""
for _ in $(seq 1 120); do
  url=$(sed -n 's/^DATABASE_URL=//p' "$log" | head -n1)
  [ -n "$url" ] && break
  kill -0 "$db_pid" 2>/dev/null || { cat "$log"; echo "test database failed to start"; exit 1; }
  sleep 0.5
done
[ -n "$url" ] || { cat "$log"; echo "test database did not print DATABASE_URL"; exit 1; }
export TEST_DATABASE_URL="$url"
echo "test database: $url"

cd collector
go vet ./...
unformatted=$(gofmt -l .)
if [ -n "$unformatted" ]; then
  echo "gofmt needed on:"
  echo "$unformatted"
  exit 1
fi
go test ./...
