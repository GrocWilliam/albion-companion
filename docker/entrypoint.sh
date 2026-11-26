#!/usr/bin/env bash
# Container entrypoint (see docs/architecture.md, Deployment). Works from $APP_DIR (default /app):
#   1. START_POSTGRES=1 (default): initialise $PGDATA on first start, start the bundled PostgreSQL 16 and wait for it.
#      START_POSTGRES=0: use the external database at $DATABASE_URL (docker-compose.yml).
#   2. apply the drizzle/ migrations (same code as `make migrate`), retrying while the database comes up;
#   3. import $DUMPS_DIR (default: the bundled sample) only when `items` is empty;
#   4. COLLECTOR_ENABLED=1 (default) and build/collector executable: run the collector in the background;
#   4b. BACKUP_ENABLED=1 (default): in the background, run scripts/backup.sh daily at 04:00 UTC into $BACKUP_DIR
#      (default /var/lib/postgresql/backups); a failed backup is logged and never stops the web app;
#   5. exec the web app (bun build/index.js) on $PORT (default 8080).
set -euo pipefail

APP_DIR=${APP_DIR:-/app}
START_POSTGRES=${START_POSTGRES:-1}
PGDATA=${PGDATA:-/var/lib/postgresql/data}
PG_BIN=${PG_BIN:-/usr/lib/postgresql/16/bin}
PG_USER=${PG_USER:-postgres}
PG_DB=${PG_DB:-albion}
PORT=${PORT:-8080}
COLLECTOR_ENABLED=${COLLECTOR_ENABLED:-1}
BACKUP_ENABLED=${BACKUP_ENABLED:-1}
BACKUP_DIR=${BACKUP_DIR:-/var/lib/postgresql/backups}
DUMPS_DIR=${DUMPS_DIR:-$APP_DIR/tests/fixtures/dumps}
export APP_DIR PGDATA PORT DUMPS_DIR BACKUP_DIR

log() { echo "entrypoint: $*" >&2; }

cd "$APP_DIR"

# Runs a command as the PostgreSQL account (initdb and postgres refuse root).
as_pg() {
  if [ "$(id -u)" = 0 ]; then
    runuser -u "$PG_USER" -- "$@"
  else
    "$@"
  fi
}

if [ "$START_POSTGRES" = 1 ]; then
  export DATABASE_URL=${DATABASE_URL:-postgres://$PG_USER@127.0.0.1:5432/$PG_DB}
  mkdir -p "$PGDATA" /var/run/postgresql
  if [ "$(id -u)" = 0 ]; then chown -R "$PG_USER:$PG_USER" "$PGDATA" /var/run/postgresql; fi
  if [ ! -s "$PGDATA/PG_VERSION" ]; then
    log "initialising $PGDATA"
    as_pg "$PG_BIN/initdb" -D "$PGDATA" -U "$PG_USER" --auth=trust --encoding=UTF8 >/dev/null
  fi
  log "starting PostgreSQL"
  as_pg "$PG_BIN/pg_ctl" -D "$PGDATA" -w -t 60 -l "$PGDATA/server.log" \
    -o "-c listen_addresses=127.0.0.1 -p 5432 -k /var/run/postgresql" start >/dev/null
  if ! as_pg "$PG_BIN/psql" -h 127.0.0.1 -U "$PG_USER" -d postgres -tAc \
    "select 1 from pg_database where datname = '$PG_DB'" | grep -q 1; then
    as_pg "$PG_BIN/createdb" -h 127.0.0.1 -U "$PG_USER" "$PG_DB"
  fi
fi

: "${DATABASE_URL:?DATABASE_URL must be set when START_POSTGRES=0}"
export DATABASE_URL

log "applying migrations"
for attempt in $(seq 1 30); do
  if bun src/lib/server/db/migrate.ts; then break; fi
  if [ "$attempt" = 30 ]; then
    log "migrations failed"
    exit 1
  fi
  sleep 1
done

log "importing $DUMPS_DIR if items is empty"
bun importer/index.ts --if-empty

if [ "$COLLECTOR_ENABLED" = 1 ]; then
  if [ -x build/collector ]; then
    log "starting the collector"
    ( rc=0; build/collector || rc=$?; log "collector exited with $rc" ) &
  else
    log "collector binary not found, skipped"
  fi
fi

if [ "$BACKUP_ENABLED" = 1 ]; then
  log "backups scheduled daily at 04:00 UTC in $BACKUP_DIR"
  (
    while true; do
      now=$(date -u +%s)
      next=$(date -u -d "$(date -u +%F) 04:00:00" +%s)
      if [ "$next" -le "$now" ]; then next=$((next + 86400)); fi
      wait_s=$((next - now))
      log "next backup in $wait_s s"
      sleep "$wait_s" || true
      rc=0
      path=$(bash scripts/backup.sh) || rc=$?
      if [ "$rc" = 0 ]; then log "backup written $path"; else log "backup failed ($rc)"; fi
    done
  ) &
fi

log "starting the web app on port $PORT"
exec bun build/index.js
