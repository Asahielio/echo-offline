#!/bin/bash
set -euo pipefail
OUT="$PWD/../dist"
mkdir -p "$OUT"
D="$1"
python3 -B portable/prepare.py "$D"
if [[ $# == 2 ]];then
  cp "$2" "$D/Echo.apk"
else
  bash portable/android.sh "$D"
fi
python3 -IB - "$D" <<'PYQA'
import sys,zipfile,hashlib
from pathlib import Path
base=Path(sys.argv[1])
with zipfile.ZipFile(base/'Echo.apk') as z:
 want={'assets/'+p.name:p for p in (base/'site').iterdir()}
 have=[n for n in z.namelist() if n.startswith("assets/")]
 if sorted(have)!=sorted(want):raise ValueError('APK assets differ')
 def digest(f):
  h=hashlib.sha256()
  for b in iter(lambda:f.read(524288),b''):h.update(b)
  return h.digest()
 for name,path in want.items():
  with z.open(name) as a,path.open('rb') as b:
   if digest(a)!=digest(b):raise ValueError('Unexpected '+name)
 print('Android/desktop asset parity:',len(want))
PYQA
bash portable/build.sh "$D"
cd "$D"
APP="Echo.app/Contents"
mkdir -p "$APP/MacOS"
lipo -create Echo-darwin-arm64 Echo-darwin-amd64 -output "$APP/MacOS/Echo"
python3 -B - <<'PY'
import plistlib
with open("Echo.app/Contents/Info.plist","wb") as f:
 plistlib.dump(dict(CFBundleExecutable='Echo',CFBundleIdentifier='app.echo.offline.practice',CFBundleName='Echo',CFBundlePackageType='APPL',CFBundleVersion='215',CFBundleShortVersionString='2.1.0',LSMinimumSystemVersion='13.0',LSUIElement=True),f)
PY
codesign --force -s - Echo.app
codesign --verify --strict --verbose Echo.app
cp Echo-windows-arm64 "$OUT/Echo-Windows-ARM64.exe"
cp Echo-windows-amd64 "$OUT/Echo-Windows-x64.exe"
cp Echo.apk "$OUT/Echo-Android.apk"
chmod 644 "$OUT/Echo-Android.apk"
ditto -c -k --keepParent --norsrc Echo.app "$OUT/Echo-Mac-Universal.zip"
cp site/{NOTICE,LICENSE,GO-LICENSE} "$OUT/"
cd "$OUT"
shasum -a 256 Echo-Android.apk Echo-Mac-Universal.zip Echo-Windows-ARM64.exe Echo-Windows-x64.exe > SHA256SUMS
shasum -a 256 -c SHA256SUMS
