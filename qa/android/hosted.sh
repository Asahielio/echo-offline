#!/usr/bin/env bash
# Disposable hosted runner only. No personal device, signing key, or application data.
set -euo pipefail
[[ $GITHUB_ACTIONS == true && $RUNNER_OS == Linux && "$TAG" =~ ^v[0-9]+\.[0-9]+\.[0-9]+(-[a-z]+\.[0-9]+)?$ ]]
[[ $API =~ ^(34|35|36)$ ]]
raw="https://raw.githubusercontent.com/$GITHUB_REPOSITORY"
get(){ curl -q -fsSL --proto '=https' --proto-redir '=https' --max-time 280 --retry 2 "$1" -o "$2"; }
base="https://github.com/$GITHUB_REPOSITORY/releases/download/$TAG"
ref="$TAG"
if [[ "$STAGE" == candidate || "$STAGE" == routing ]];then base="$raw/$GITHUB_SHA/downloads"; ref=$GITHUB_SHA;fi
if [[ "$STAGE" == draft ]];then
  echo "$MANIFEST  SHA256SUMS" | sha256sum -c -
else
  echo "Fetching Android release from $base"
  get "$base/Echo-Android.apk" Echo-Android.apk
  get "$base/SHA256SUMS" SHA256SUMS
  get "$raw/$ref/downloads/SHA256SUMS" expected
  cmp expected SHA256SUMS
fi
grep '  Echo-Android.apk$' SHA256SUMS | sha256sum -c -
for f in android/Check.java android/AndroidManifest.xml android/entry.py sample.js fixtures.py score.py;do
  get "$raw/$GITHUB_SHA/qa/$f" "$(basename "$f")"
done
bt="$ANDROID_HOME/build-tools/35.0.0"
jar="$ANDROID_HOME/platforms/android-35/android.jar"
"$bt/apksigner" verify --print-certs Echo-Android.apk | tee cert
grep -q 'SHA-256 digest: 165a4e9b9cbfb5678df213fe1d94c50801aa1845b69889265904225d0957f925' cert
"$bt/aapt2" dump permissions Echo-Android.apk | tee permissions
if grep -q 'android.permission.INTERNET' permissions;then exit 1;fi
echo "Public speech fixtures"
get "$raw/$GITHUB_SHA/qa/fixtures/test-clean-48.zip" clips.zip
python3 -IB fixtures.py clips.zip voices
cp sample.js voices/
# Android Instrumentation requires matching signatures. The release itself is tested first.
# Use a one-run key for the instrumented pass. Never publish this key or the test APK.
mkdir classes dex
javac -encoding UTF-8 -proc:none --release 8 -classpath "$jar" -d classes Check.java
"$bt/d8" --min-api 28 --lib "$jar" --output dex classes/app/echo/offline/qa/*.class
"$bt/aapt2" link -o qa.apk --manifest AndroidManifest.xml -I "$jar" -A voices
zip -q -j qa.apk dex/classes.dex
"$bt/zipalign" -f 4 qa.apk aligned.apk
export QA_STORE_PASS
QA_STORE_PASS=$(openssl rand -hex 24)
keytool -genkeypair -alias test -keystore qa.p12 -storepass:env QA_STORE_PASS -keyalg RSA -keysize 2048 -validity 2 -dname 'CN=Temporary UI fixture'
for input in Echo-Android.apk aligned.apk; do
  "$bt/apksigner" sign --ks qa.p12 --ks-pass env:QA_STORE_PASS --v4-signing-enabled false --out "qa-$input" "$input"
done
if [[ "$STAGE" == routing ]];then
  mkdir -p testhost/res/drawable
  get "$raw/$GITHUB_SHA/src/portable/AndroidManifest.xml" testhost/AndroidManifest.xml
  get "$raw/$GITHUB_SHA/src/portable/icon.xml" testhost/res/drawable/icon.xml
  sed -i '/uses-permission.*RECORD_AUDIO/a <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS"/>' testhost/AndroidManifest.xml
  unzip -q Echo-Android.apk 'assets/*' classes.dex -d testhost
  "$bt/aapt2" compile --dir testhost/res -o testhost/res.zip
  "$bt/aapt2" link testhost/res.zip -o testhost/raw.apk --manifest testhost/AndroidManifest.xml -I "$jar" -A testhost/assets -0 gz
  zip -j -q testhost/raw.apk testhost/classes.dex
  "$bt/zipalign" -f 4 testhost/raw.apk testhost/route.apk
  "$bt/apksigner" sign --ks qa.p12 --ks-pass env:QA_STORE_PASS --v4-signing-enabled false --out testhost/probe.apk testhost/route.apk
fi
unset QA_STORE_PASS
image="system-images;android-$API;google_apis;x86_64"
[[ -c /dev/kvm ]] || { echo "KVM missing"; exit 1; }
# Only the current hosted runner user needs access, only during this ephemeral job.
if [[ ! -w /dev/kvm ]];then sudo setfacl -m "u:$(id -un):rw" /dev/kvm;fi
tools="$ANDROID_HOME/cmdline-tools/latest/bin"
if [[ ! -x "$tools/sdkmanager" ]];then
  tools=$(dirname "$(find "$ANDROID_HOME/cmdline-tools" -name sdkmanager -type f|sort -V|tail -1)")
fi
test -x "$tools/avdmanager"
"$tools/sdkmanager" --version
"$tools/sdkmanager" --install "emulator" "$image" </dev/null > sdk.log || { tail -15 sdk.log;exit 1; }
export ANDROID_USER_HOME="$RUNNER_TEMP/echo-android"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
mkdir -p "$ANDROID_AVD_HOME"
avd="$ANDROID_AVD_HOME/echo_qa.avd"
echo no | "$tools/avdmanager" create avd -n echo_qa -k "$image" --device pixel_6 -p "$avd"
test -s "$avd/config.ini"
printf 'avd.ini.encoding=UTF-8\npath=%s\ntarget=android-%s\n' "$avd" "$API" > "$ANDROID_AVD_HOME/echo_qa.ini"
"$ANDROID_HOME/emulator/emulator" -list-avds |grep -Fx echo_qa
export ANDROID_SERIAL=emulator-5554 ECHO_ADB="$ANDROID_HOME/platform-tools/adb"
device(){ "$ECHO_ADB" -s "$ANDROID_SERIAL" "$@"; }
"$ANDROID_HOME/emulator/emulator" -avd echo_qa -port 5554 -gpu swiftshader -no-snapshot -no-window -no-boot-anim -no-audio -cores 2 -memory 3072 >boot.log 2>&1 &
emu=$!
trap 'if [[ $? -ne 0 ]];then tail -15 boot.log; fi; device emu kill || true' EXIT
for i in $(seq 1 120);do
  if ! kill -0 "$emu" 2>/dev/null;then tail -15 boot.log;exit 1;fi
  if device shell getprop sys.boot_completed 2>/dev/null|grep -q '^1';then break;fi
  sleep 2
done
device shell getprop sys.boot_completed |grep -q '^1'
device shell getprop ro.build.version.release
device shell getprop ro.product.cpu.abi
device shell dumpsys webviewupdate |grep 'Current WebView package'
device shell svc power stayon true
device shell input keyevent 82
device install --no-incremental Echo-Android.apk
pkg=app.echo.offline.practice
device shell am start -W -n "$pkg/.Main"
if [[ "$STAGE" == routing ]];then
  echo "Checking the UI on the signed candidate"
  python3 -IB entry.py || touch entry.failed
else
  python3 -IB entry.py
fi
device shell am force-stop "$pkg"
device uninstall "$pkg"
device install --no-incremental qa-Echo-Android.apk
device install --no-incremental qa-aligned.apk
device shell pm grant "$pkg" android.permission.RECORD_AUDIO
if [[ "$STAGE" == routing ]];then
  for config in baseline routing;do
    if [[ $config == routing ]];then
      device install -r --no-incremental testhost/probe.apk
      device shell pm grant "$pkg" android.permission.RECORD_AUDIO
    fi
    echo "Microphone probe: $config"
    device shell am instrument -w -r -e mode route app.echo.offline.qa/.Check |tee "$config.log"
    grep -q 'stream=PASS' "$config.log"
  done
  test ! -e entry.failed
  exit 0
fi
measure(){
  local profile=$1 count=$2 mode=$3
  echo "WebView test $profile, $mode ($count)"
  device shell am instrument -w -r -e mode "$mode" -e profile "$profile" -e count "$count" app.echo.offline.qa/.Check >"$profile.log" &
  local pid=$!
  echo "t pid renderer appPssKiB webPssKiB availableKiB appCPU webCPU" >"$profile.mem"
  while kill -0 "$pid" 2>/dev/null;do
    device shell 'pid=$(pidof app.echo.offline.practice); r=$(dumpsys activity services app.echo.offline.practice|sed -n "s/^ *app=ProcessRecord{[^ ]* \([0-9]*\):.*webview:sandboxed.*/\1/p" |head -1)
    if [ -n "$pid" ] && [ -n "$r" ]; then
       t=$(cut -d" " -f1 /proc/uptime)
       a=$(dumpsys meminfo "$pid"|awk "/TOTAL PSS:/{print \$3}")
       b=$(dumpsys meminfo "$r"|awk "/TOTAL PSS:/{print \$3}")
       avail=$(awk "/MemAvailable:/{print \$2}" /proc/meminfo)
       t1=$(ps -p "$pid" -o TIME|tail -1);t2=$(ps -p "$r" -o TIME|tail -1)
       echo "$t $pid $r $a $b $avail $t1 $t2"
    fi' >>"$profile.mem"
    sleep 3
  done
  wait "$pid"
  grep -E 'QA (boot|start|end|demo|history|released|mic|endpoint|layout|profile)|INSTRUMENTATION_RESULT' "$profile.log" || true
  grep -q 'stream=PASS' "$profile.log" || { tail -12 "$profile.log"; device logcat -d -b crash |tail -10;exit 1; }
  python3 -IB score.py "$profile.log" voices "$count"
}
if [[ $API == 35 ]];then
  measure shipped 48 mic
else
  measure shipped 4 idle
fi
if [[ "$STAGE" == compare ]];then
  measure compact 48 bench
fi
