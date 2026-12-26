#!/bin/bash
# Run from src, with a private scratch directory passed as the first argument.
set -eu
: "${JAVA_HOME:?Set JAVA_HOME to a reviewed JDK 21}"
: "${ANDROID_SDK_ROOT:?Set ANDROID_SDK_ROOT to the Android SDK}"
bt="$ANDROID_SDK_ROOT/build-tools/35.0.0"
jar="$ANDROID_SDK_ROOT/platforms/android-35/android.jar"
signing="${ECHO_SIGNING_DIR:-$HOME/Library/Application Support/EchoEnglish/AndroidBetaSigning}"
test -r "$signing/beta.p12" && test -r "$signing/beta.secret" || {
  echo "Missing beta signing files. See BUILD.md. The release key is never auto-created." >&2
  exit 1
}
umask 077
D=$(cd "$1" && pwd)
src="$PWD/portable"
work=$(mktemp -d "$D/android.XXXXXXXX")
cd "$work"
export PATH="$JAVA_HOME/bin:$PATH"
export JAVA_TOOL_OPTIONS="-Xmx192m -XX:ActiveProcessorCount=1 -XX:+UseSerialGC"
mkdir -p res/drawable classes dex
cp "$src/icon.xml" res/drawable/
javac -encoding UTF-8 -proc:none --release 8 -classpath "$jar" -d classes "$src/Main.java"
"$bt/d8" --min-api 28 --lib "$jar" --output dex classes/app/echo/offline/practice/*.class
"$bt/aapt2" compile --dir res -o res.zip
"$bt/aapt2" link res.zip -o unsigned.apk --manifest "$src/AndroidManifest.xml" -I "$jar" -A "$D/site" -0 gz
zip -j -q unsigned.apk dex/classes.dex
"$bt/zipalign" -f 4 unsigned.apk ready.apk
"$bt/apksigner" sign --ks "$signing/beta.p12" --ks-key-alias echo --ks-pass "file:$signing/beta.secret" --v4-signing-enabled false --out Echo.apk ready.apk
"$bt/apksigner" verify --verbose --print-certs Echo.apk
"$bt/zipalign" -c 4 Echo.apk
"$bt/aapt2" dump badging Echo.apk | head -9
cp Echo.apk "$D/Echo.apk"
