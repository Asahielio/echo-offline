set -eu
out=$PWD/../dist
cd "$1"
export GOCACHE="$PWD/gocache" GOENV=off GOPROXY=off CGO_ENABLED=0 GOMAXPROCS=1
GOOS=windows GOARCH=arm64 go/bin/go build -p 1 -trimpath -ldflags="-s -w" -o "$out/Echo-Windows-ARM64.exe" main.go
cd "$out"
shasum -a 256 Echo-* > SHA256SUMS
shasum -a 256 -c SHA256SUMS
