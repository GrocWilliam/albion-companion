# Shared shell helpers for acceptance run.sh scripts: a test database, the built app, and cleanup.
# Source it from a run.sh that has already cd'ed to the repository root:
#
#   source tests/acceptance/support/stack.sh
#   build_app                          # make build, unless FORGE_PREBUILT is set
#   start_test_db                      # exports DATABASE_URL (bun scripts/test-db.ts serve)
#   start_app APP_URL "$DATABASE_URL"  # the built app on a free port; sets APP_URL once it answers GET /health
#
# Everything started here is stopped on exit (trap installed when this file is sourced). Functions return non-zero on
# failure and print the relevant log; they never exit the caller, so a run.sh can still run its tests and report.

STACK_TMP=$(mktemp -d "${TMPDIR:-/tmp}/acceptance-stack.XXXXXX")
STACK_PIDS=()

stack_stop_all() {
  local pid
  # Reverse order: apps first, then the databases they use.
  for ((i = ${#STACK_PIDS[@]} - 1; i >= 0; i--)); do
    pid=${STACK_PIDS[$i]}
    if kill -0 "$pid" 2>/dev/null; then
      kill -TERM "$pid" 2>/dev/null
      for _ in $(seq 1 100); do kill -0 "$pid" 2>/dev/null || break; sleep 0.1; done
      kill -KILL "$pid" 2>/dev/null
    fi
  done
  rm -rf "$STACK_TMP"
}
trap stack_stop_all EXIT
trap 'exit 130' INT TERM

# A free TCP port in 10000-32767, never 10080 (browsers refuse it).
free_port() {
  node -e "const net=require('net');(function t(){const p=10000+Math.floor(Math.random()*22000);if(p===10080)return t();const s=net.createServer().once('error',t).listen(p,()=>{console.log(p);s.close()})})()"
}

# Builds the app with make build unless FORGE_PREBUILT is set (CI builds once beforehand).
build_app() {
  if [ -n "${FORGE_PREBUILT:-}" ]; then
    echo "FORGE_PREBUILT set: using the existing build/"
    return 0
  fi
  make build
}

# Starts `bun scripts/test-db.ts serve` in the background and exports DATABASE_URL from its first stdout line.
start_test_db() {
  local log="$STACK_TMP/test-db-$RANDOM.log"
  bun scripts/test-db.ts serve >"$log" 2>&1 &
  local pid=$!
  STACK_PIDS+=("$pid")
  local line
  for _ in $(seq 1 600); do
    line=$(grep -m1 '^DATABASE_URL=' "$log" 2>/dev/null)
    if [ -n "$line" ]; then
      export DATABASE_URL=${line#DATABASE_URL=}
      return 0
    fi
    if ! kill -0 "$pid" 2>/dev/null; then break; fi
    sleep 0.1
  done
  echo "start_test_db: no DATABASE_URL line from bun scripts/test-db.ts serve; its output:" >&2
  cat "$log" >&2
  return 1
}

# start_app <var> <database url>: starts the built app (bun build/index.js) with PORT on a free port and that
# DATABASE_URL, then exports <var> as its base URL once GET /health answers (any status: a down database answers 503).
start_app() {
  local var=$1
  local db_url=$2
  local port
  port=$(free_port)
  local log="$STACK_TMP/app-$port.log"
  PORT=$port DATABASE_URL=$db_url bun build/index.js >"$log" 2>&1 &
  local pid=$!
  STACK_PIDS+=("$pid")
  local base="http://localhost:$port"
  for _ in $(seq 1 300); do
    if ! kill -0 "$pid" 2>/dev/null; then break; fi
    if node -e "fetch(process.argv[1]+'/health',{signal:AbortSignal.timeout(2000)}).then(()=>process.exit(0),()=>process.exit(1))" "$base"; then
      export "$var=$base"
      return 0
    fi
    sleep 0.1
  done
  echo "start_app: the app on port $port never answered GET /health; its log:" >&2
  cat "$log" >&2
  return 1
}
