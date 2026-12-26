#!/bin/bash
set -euo pipefail
cd "$1"
export GOCACHE="$PWD/gocache" GOTELEMETRY=off GOENV=off GOPROXY=off CGO_ENABLED=0 GOTOOLCHAIN=local
export GOMAXPROCS="${GOMAXPROCS:-1}"
for pair in darwin:arm64 windows:amd64 darwin:amd64 windows:arm64;do
 GOOS=${pair%:*} GOARCH=${pair#*:} go/bin/go build -buildvcs=false -p "$GOMAXPROCS" -trimpath -ldflags="-s -w" -o "Echo-${pair%:*}-${pair#*:}" main.go
done
