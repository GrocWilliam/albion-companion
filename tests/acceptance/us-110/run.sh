#!/usr/bin/env bash
# Acceptance tests for #110: "The us-7 server selector test must not race hydration".
#
# Criteria:
#  1. Given /en loaded in a browser, when hydration finishes, <body> has data-hydrated="true"; the server-rendered HTML
#     does not (hydration.test.ts, browser).
#  2. Given the us-7 server selector test, chooseServer runs once the page is hydrated, so the server cookie is set
#     (hydration.test.ts, browser).
#  3. Given us-41/migrate.test.ts, each afterAll hook declares a timeout of at least the time it waits for, 30 s at
#     least (timeouts.test.ts).
#  4. make test exits 0; bash tests/acceptance/us-7/run.sh and bash tests/acceptance/us-41/run.sh pass (suites.test.ts).
#  5. No test here runs another suite repeatedly or under artificial load: suites.test.ts runs each of them once.
#
# Phase 1 starts the built app (`bun build/index.js`) on a free port and runs the HTTP and browser tests against it.
# Phase 2 stops that server first: the us-7 script rebuilds build/ unless FORGE_PREBUILT is set.
# Builds unless FORGE_PREBUILT is set.
cd "$(dirname "$0")/../../.." || exit 1

make deps || echo "make deps failed: the tests needing dependencies will fail"
if [ -z "${FORGE_PREBUILT:-}" ]; then
  make build || echo "make build failed: the HTTP and browser tests will fail"
fi

server_pid=""
log=$(mktemp)
cleanup() { [ -n "$server_pid" ] && kill "$server_pid" 2>/dev/null; wait "$server_pid" 2>/dev/null; rm -f "$log"; }
trap cleanup EXIT

if [ -f build/index.js ]; then
  PORT=$(node -e "const net=require('net');(function t(){const p=10000+Math.floor(Math.random()*22000),s=net.createServer().once('error',t).listen(p,'127.0.0.1',()=>{console.log(p);s.close()})})()")
  HOST=127.0.0.1 PORT=$PORT ORIGIN="http://127.0.0.1:$PORT" bun build/index.js >"$log" 2>&1 &
  server_pid=$!
  for _ in $(seq 1 100); do
    code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/health" || true)
    [ "$code" != "000" ] && [ -n "$code" ] && break
    kill -0 "$server_pid" 2>/dev/null || break
    sleep 0.2
  done
  if [ "${code:-000}" != "000" ]; then
    export BASE_URL="http://127.0.0.1:$PORT"
  else
    echo "the server did not answer; its log:"; cat "$log"
  fi
else
  echo "build/index.js is missing: the HTTP and browser tests will fail"
fi

bun test --timeout 60000 ./tests/acceptance/us-110/hydration.test.ts ./tests/acceptance/us-110/timeouts.test.ts
status=$?

cleanup
server_pid=""

bun test --timeout 2400000 ./tests/acceptance/us-110/suites.test.ts || status=1
exit $status
