#!/usr/bin/env bash
# Acceptance tests for #124: Builds list page with saved builds of this browser.
#   builds.test.ts  HTTP (no database): New build button en/fr; savedBuilds.ts unit behavior (cap 20, move to front,
#                   invalid storage); (browser) saved list order/links and empty state.
# The criterion "us-7/run.sh and make test pass" is covered by those suites themselves (us-7's pages.test.ts is updated).
# The server is started directly (no container), with no DATABASE_URL.
cd "$(dirname "$0")/../../.." || exit 1

make deps || echo "make deps failed"
if [ -z "${FORGE_PREBUILT:-}" ]; then
  make build || echo "make build failed: the HTTP tests will fail"
fi

server_pid=""
log=$(mktemp)
cleanup() { [ -n "$server_pid" ] && kill "$server_pid" 2>/dev/null; wait "$server_pid" 2>/dev/null; rm -f "$log"; }
trap cleanup EXIT

if [ -f build/index.js ]; then
  PORT=$(node -e "const net=require('net');(function t(){const p=10000+Math.floor(Math.random()*22000),s=net.createServer().once('error',t).listen(p,'127.0.0.1',()=>{console.log(p);s.close()})})()")
  env -u DATABASE_URL HOST=127.0.0.1 PORT=$PORT ORIGIN="http://127.0.0.1:$PORT" bun build/index.js >"$log" 2>&1 &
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
  echo "build/index.js is missing: the HTTP tests will fail"
fi

bun test --timeout 30000 ./tests/acceptance/us-124/builds.test.ts
exit $?
