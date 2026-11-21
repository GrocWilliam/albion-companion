#!/usr/bin/env bash
# Acceptance tests for #7: "Build the header, footer, language switcher, server selector and coming-soon pages with the e2e harness".
#   pages.test.ts    HTTP: layout texts and links, language switch href, server cookie, 404 pages
#   browser.test.ts  (browser) language switch click + cookie, server selector persistence, keyboard reach
#   make.test.ts     make test (with make e2e last) on a clean checkout copy
# The server is started here directly (`bun build/index.js`), not through a container. Builds unless FORGE_PREBUILT is set.
cd "$(dirname "$0")/../../.." || exit 1

make deps || echo "make deps failed: the tests needing dependencies will fail"
if [ -z "${FORGE_PREBUILT:-}" ]; then
  make build || echo "make build failed: the HTTP tests will fail"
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
  echo "build/index.js is missing: the HTTP tests will fail"
fi

bun test --timeout 30000 ./tests/acceptance/us-7/pages.test.ts ./tests/acceptance/us-7/browser.test.ts ./tests/acceptance/us-7/make.test.ts
exit $?
