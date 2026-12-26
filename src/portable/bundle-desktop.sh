#!/bin/bash
# A clean work directory, with no signing material. Use the exact signed Android app as a cross-check.
set -euo pipefail
test "$(uname -m)" = arm64
work=$1
apk=$2
[[ $work = /* && $apk = /* ]]
test -s "$apk"
mkdir -p "$work"
get(){ curl -q -fsSL --retry 3 --max-time 220 --proto '=https' --proto-redir '=https' "$1" -o "$work/$2"; }
get 'https://proxy.golang.org/golang.org/toolchain/@v/v0.0.1-go1.27.5.darwin-arm64.zip' go3.zip
get 'https://registry.npmjs.org/vosk-browser/-/vosk-browser-0.0.8.tgz' vosk.tgz
unzip -p "$apk" assets/model.tar.gz > "$work/model.tar.gz"
cp ../LICENSE "$work/LICENSE"
bash portable/bootstrap.sh "$work"
bash portable/package.sh "$work" "$apk"
lipo -verify_arch arm64 x86_64 "$work/Echo.app/Contents/MacOS/Echo"
cmp ../NOTICE "$work/site/NOTICE"
cmp ../GO-LICENSE "$work/site/GO-LICENSE"
