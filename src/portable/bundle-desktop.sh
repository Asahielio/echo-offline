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
python3 -IB portable/assets.py --apk "$apk" "$work"
cp ../LICENSE "$work/LICENSE"
bash portable/bootstrap.sh "$work"
bash portable/package.sh "$work" "$apk"
lipo "$work/Echo.app/Contents/MacOS/Echo" -verify_arch arm64 x86_64
cmp ../NOTICE "$work/site/NOTICE"
cmp ../GO-LICENSE "$work/site/GO-LICENSE"
