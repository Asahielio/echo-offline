set -eu
cd "$1"
export GOCACHE="$PWD/gocache" GOTELEMETRY=off GOENV=off GOPROXY=off CGO_ENABLED=0 GOMAXPROCS=3
for pair in darwin:arm64 windows:amd64 darwin:amd64;do
 GOOS=${pair%:*} GOARCH=${pair#*:} go/bin/go build -p 2 -trimpath -ldflags="-s -w" -o "Echo-${pair%:*}-${pair#*:}" main.go
done
