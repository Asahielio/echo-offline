#!/bin/bash
# Build inside an empty directory. Pinned toolchain runs on Apple silicon.
set -euo pipefail
manifest="$PWD/portable/dependencies.sha256"
cd "$1"
test ! -e go
shasum -a 256 -c "$manifest"
unzip -q go3.zip
mv golang.org/toolchain* go
chmod +x go/bin/* go/pkg/tool/*/*
find go/src -name _go.mod -exec sh -c 'cp "$1" "${1%_go.mod}go.mod"' _ {} \;
tar xOf vosk.tgz package/dist/vosk.js > vosk.js
test -s vosk.js
