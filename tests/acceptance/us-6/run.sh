#!/usr/bin/env bash
# Acceptance tests for #6: "Add EN/FR i18n, locale-prefixed routes, the root redirect and the key-parity check".
# `bun test`; no browser (every criterion is about HTTP responses, functions, scripts or make targets).
#   routes.test.ts  GET / redirects (Accept-Language, lang cookie, query kept), GET /en, /fr (<html lang>), /de (404),
#                   against the built server started here (`bun build/index.js` on a free port)
#   i18n.test.ts    localizePath, scripts/check-i18n.ts, make i18n and make test (in a clean temp copy)
# Builds with `make build` unless FORGE_PREBUILT is set (CI builds once beforehand).
cd "$(dirname "$0")/../../.." || exit 1

make deps || echo "make deps failed: the tests needing dependencies will fail"
if [ -z "${FORGE_PREBUILT:-}" ]; then
  make build || echo "make build failed: the HTTP tests will fail"
fi

server_pid=""
cleanup() { [ -n "$server_pid" ] && kill "$server_pid" 2>/dev/null; wait "$server_pid" 2>/dev/null; }
trap cleanup EXIT

if [ -f build/index.js ]; then
  PORT=$(node -e "const net=require('net');(function t(){const p=10000+Math.floor(Math.random()*22000),s=net.createServer().once('error',t).listen(p,'127.0.0.1',()=>{console.log(p);s.close()})})()")
  HOST=127.0.0.1 PORT=$PORT ORIGIN="http://127.0.0.1:$PORT" bun build/index.js >/tmp/us-6-server.$$.log 2>&1 &
  server_pid=$!
  # /health may not exist yet (a later story adds it): any HTTP answer means the server is up.
  for _ in $(seq 1 100); do
    code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/health" || true)
    [ "$code" != "000" ] && [ -n "$code" ] && break
    kill -0 "$server_pid" 2>/dev/null || break
    sleep 0.2
  done
  if [ "${code:-000}" != "000" ]; then
    export BASE_URL="http://127.0.0.1:$PORT"
  else
    echo "the server did not answer; its log:"; cat /tmp/us-6-server.$$.log
  fi
else
  echo "build/index.js is missing: the HTTP tests will fail"
fi

bun test ./tests/acceptance/us-6/routes.test.ts ./tests/acceptance/us-6/i18n.test.ts
status=$?
rm -f /tmp/us-6-server.$$.log
exit $status
