set -eu
OUT="$PWD/../dist"
mkdir -p "$OUT"
D="$1"
python3 -B portable/prepare.py "$D"
bash portable/build.sh "$D"
bash portable/android.sh "$D"
cd "$D"
APP="Echo.app/Contents"
mkdir -p "$APP/MacOS"
lipo -create Echo-darwin-arm64 Echo-darwin-amd64 -output "$APP/MacOS/Echo"
python3 -B - <<'PY'
import plistlib
with open("Echo.app/Contents/Info.plist","wb") as f:
 plistlib.dump(dict(CFBundleExecutable='Echo',CFBundleIdentifier='app.echo.offline.practice',CFBundleName='Echo',CFBundlePackageType='APPL',CFBundleVersion='210',CFBundleShortVersionString='2.1',LSMinimumSystemVersion='13.0',LSUIElement=True),f)
PY
codesign --force -s - Echo.app
codesign --verify --strict --verbose Echo.app
cp Echo-windows-amd64 "$OUT/Echo-Windows-x64.exe"
cp Echo.apk "$OUT/Echo-Android.apk"
chmod 644 "$OUT/Echo-Android.apk"
ditto -c -k --keepParent --norsrc Echo.app "$OUT/Echo-Mac-Universal.zip"
cp site/{NOTICE,LICENSE,GO-LICENSE} "$OUT/"
cd "$OLDPWD"
bash portable/windows-arm.sh "$D"
cd "$OUT"
shasum -a 256 Echo-* > SHA256SUMS
shasum -a 256 -c SHA256SUMS
