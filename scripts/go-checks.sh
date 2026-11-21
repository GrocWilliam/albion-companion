#!/usr/bin/env bash
# Go steps of `make test`, run only when collector/go.mod exists. Go comes from the CI image's PATH.
set -euo pipefail
cd "$(dirname "$0")/../collector"

go vet ./...
unformatted=$(gofmt -l .)
if [ -n "$unformatted" ]; then
  echo "gofmt needed on:"
  echo "$unformatted"
  exit 1
fi
go test ./...
