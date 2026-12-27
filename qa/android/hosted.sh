#!/usr/bin/env bash
# Disposable hosted runner only. No personal device, signing key, or application data.
set -euo pipefail
[[ $GITHUB_ACTIONS == true && $RUNNER_OS == Linux && "$TAG" =~ ^v[0-9]+\.[0-9]+\.[0-9]+(-[a-z]+\.[0-9]+)?$ ]]
[[ $API =~ ^(31|32|33|34|35|36)$ ]]
[[ $SCENARIO =~ ^(signed|measure|session)$ ]]
ram=3072
extra=()
small=${ECHO_SMALL:-0}
if [[ $SCENARIO == session ]];then
  [[ $STAGE == public && $TAG == v2.1.0-beta.4 && $API == 35 ]]
  ram=2560
fi
if [[ $small == 1 ]];then
  [[ $STAGE == public && $TAG == v2.1.0-beta.4 && $API == 35 ]]
  # API 34+ otherwise raises the nominal RAM size. Check MemTotal in the guest below.
  ram=2048
  extra=(-lowram)
fi
raw="https://raw.githubusercontent.com/$GITHUB_REPOSITORY"
get(){ curl -q -fsSL --proto '=https' --proto-redir '=https' --max-time 280 --retry 7 --retry-max-time 210 --retry-all-errors --connect-timeout 15 "$1" -o "$2"; }
base="https://github.com/$GITHUB_REPOSITORY/releases/download/$TAG"
ref="$TAG"
if [[ "$STAGE" == candidate ]];then base="$raw/$GITHUB_SHA/downloads"; ref=$GITHUB_SHA;fi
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
bt="$ANDROID_HOME/build-tools/35.0.0"
jar="$ANDROID_HOME/platforms/android-35/android.jar"
"$bt/apksigner" verify --print-certs Echo-Android.apk | tee cert
grep -q 'SHA-256 digest: 165a4e9b9cbfb5678df213fe1d94c50801aa1845b69889265904225d0957f925' cert
"$bt/aapt2" dump permissions Echo-Android.apk | tee permissions
if grep -q 'android.permission.INTERNET' permissions;then exit 1;fi
if [[ "$TAG" == v2.1.0-beta.4 ]];then
  test "$(grep -c 'uses-permission' permissions)" = 2
  grep -q 'android.permission.RECORD_AUDIO' permissions
  grep -q 'android.permission.MODIFY_AUDIO_SETTINGS' permissions
  "$bt/aapt2" dump badging Echo-Android.apk >badging
  grep "versionCode='217' versionName='2.1.0-beta.4'" badging
  get "$raw/$GITHUB_SHA/src/portable/runtime.sha256" runtime.sha256
  for js in worker.js local.js;do
    get "$raw/$GITHUB_SHA/src/portable/$js" "source-$js"
    unzip -p Echo-Android.apk "assets/$js" | cmp - "source-$js"
  done
  test "$(wc -l <runtime.sha256)" = 6
  while read -r expected name;do
    [[ "$expected" =~ ^[0-9a-f]{64}$ && "$name" =~ ^[a-z0-9._-]+$ ]]
    echo "$expected  -" > asset.sha
    unzip -p Echo-Android.apk "assets/$name" | sha256sum -c asset.sha
  done <runtime.sha256
fi
if [[ "$SCENARIO" == signed ]];then
  get "$raw/$GITHUB_SHA/qa/android/entry.py" entry.py
else
  for f in android/Check.java android/AndroidManifest.xml sample.js fixtures.py score.py;do
    get "$raw/$GITHUB_SHA/qa/$f" "$(basename "$f")"
  done
  echo "Public speech fixtures"
  get "$raw/$GITHUB_SHA/qa/fixtures/test-clean-48.zip" clips.zip
  python3 -IB fixtures.py clips.zip voices
  cp sample.js voices/
  if [[ $SCENARIO == session ]];then
    get "$raw/$GITHUB_SHA/qa/session.js" voices/session.js
    get "$raw/$GITHUB_SHA/qa/duration.py" duration.py
  fi
  if [[ $TAG == v2.1.0-beta.4 ]];then
    get "$raw/$GITHUB_SHA/qa/movie.js" voices/movie.js
    get "$raw/$GITHUB_SHA/qa/fixtures/echo-dialogue.mp4" voices/echo-dialogue.mp4
    echo '40f90230ab7678cc8aa6c4381b49250eaae5d3b4db61c55039578cb635948507  voices/echo-dialogue.mp4'|sha256sum -c -
  fi
  # Android Instrumentation requires matching signatures. The original signature is tested on a separate AVD.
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
  unset QA_STORE_PASS
fi
image="system-images;android-$API;google_apis;x86_64"
# On some hosted VMs /dev/kvm is recreated after the last emulator leaves.
# Recheck only this runner user's ACL for each launch. Never grant global access.
check_kvm(){
  [[ $GITHUB_ACTIONS == true && "$RUNNER_ENVIRONMENT" == github-hosted && -c /dev/kvm ]] || { echo "Hosted KVM missing";exit 1; }
  if [[ ! -w /dev/kvm || ! -r /dev/kvm ]];then sudo -n setfacl -m "u:$(id -un):rw" /dev/kvm;fi
  [[ -w /dev/kvm && -r /dev/kvm ]] || { echo "KVM inaccessible";exit 1; }
  echo "KVM ready for current runner"
}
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
if [[ $small == 1 ]];then
  python3 -IB - "$avd/config.ini" <<'PY'
import sys
from pathlib import Path
file=Path(sys.argv[1])
new={'hw.lcd.width':'720','hw.lcd.height':'1600','hw.lcd.density':'320',
     'hw.ramSize':'2048','skin.name':'720x1600','skin.path':'720x1600'}
lines=[s for s in file.read_text().splitlines() if s.partition('=')[0].strip() not in new]
file.write_text('\n'.join(lines+[k+'='+v for k,v in new.items()])+'\n')
PY
fi
printf 'avd.ini.encoding=UTF-8\npath=%s\ntarget=android-%s\n' "$avd" "$API" > "$ANDROID_AVD_HOME/echo_qa.ini"
"$ANDROID_HOME/emulator/emulator" -list-avds |grep -Fx echo_qa
export ANDROID_SERIAL=emulator-5554 ECHO_ADB="$ANDROID_HOME/platform-tools/adb"
device(){ timeout -k 4 70 "$ECHO_ADB" -s "$ANDROID_SERIAL" "$@"; }
connected(){ timeout -k 2 5 "$ECHO_ADB" -s "$ANDROID_SERIAL" get-state 2>/dev/null |grep -qx device; }
test_update=false
if [[ $API == 31 && "$TAG" == v2.1.0-beta.4 ]];then
  get "$raw/$GITHUB_SHA/qa/android/webview-test.sh" webview-test.sh
  source ./webview-test.sh
  check_kvm
  prepare_provider
  test_update=true
  sleep 4
fi
check_kvm
"$ANDROID_HOME/emulator/emulator" -accel-check
"$ANDROID_HOME/emulator/emulator" -avd echo_qa -port 5554 -gpu swiftshader -no-snapshot -no-window -no-boot-anim -no-audio -cores 2 -memory "$ram" "${extra[@]}" >boot.log 2>&1 &
emu=$!
diagnose(){
  # This only runs on a disposable clean AVD. Do not include the audio signal or a full device log.
  tail -12 boot.log
  if ! connected;then echo 'No running test AVD to diagnose';return 0;fi
  device logcat -d -v brief |grep -E 'chromium|crashpad|AwContents|lowmemorykiller|Fatal signal' |tail -38 || true
  device shell dumpsys window | grep 'mCurrentFocus' || true
  device logcat -d -v brief |grep -Ei 'FATAL EXCEPTION|WebView.*(crashed|gone)|render process.*crash|MediaCodec.*(fail|error)|Fatal signal|ANR in |lowmemorykiller|audioflinger.*failed|AwContents.*destroyed' |tail -22 || true
  device shell dumpsys activity exit-info app.echo.offline.practice | grep -E 'process=|reason=|status=|timestamp=|description=' | head -25 || true
  device logcat -d -b crash | grep -E 'Fatal signal|FATAL EXCEPTION|Abort message|Cmdline:|signal [0-9]|#0[0-3] pc|Process: ' | tail -28 || true
}
cleanup(){
  local status=$?
  trap - EXIT
  set +e
  if [[ $status -ne 0 ]];then diagnose;fi
  if kill -0 "$emu" 2>/dev/null;then timeout -k 2 12 "$ECHO_ADB" -s "$ANDROID_SERIAL" emu kill;fi
  exit "$status"
}
trap cleanup EXIT
for i in $(seq 1 120);do
  if ! kill -0 "$emu" 2>/dev/null;then tail -15 boot.log;exit 1;fi
  if connected && device shell getprop sys.boot_completed 2>/dev/null|grep -q '^1';then break;fi
  sleep 2
done
device shell getprop sys.boot_completed |grep -q '^1'
# Wait for the input dispatcher and Android launcher to settle after the first boot.
device shell getprop ro.build.version.release
device shell getprop ro.product.cpu.abi
device shell dumpsys webviewupdate |grep 'Current WebView package'
# A clean Google APIs AVD has no credentials. Do not inject MENU during boot.
device shell svc power stayon true
# Disconnect the disposable Android guest, leaving the runner and all real devices untouched.
device shell cmd connectivity airplane-mode enable
device shell svc wifi disable
device shell svc data disable
device shell cmd connectivity airplane-mode | grep -i enabled
device shell grep MemTotal /proc/meminfo |tee guest.meminfo
if [[ $small == 1 ]];then
  total=$(awk '/^MemTotal:/{print $2}' guest.meminfo)
  screen=$(device shell wm size|tr -d '\r')
  density=$(device shell wm density|tr -d '\r')
  echo "Guest: $total KiB, $screen, $density"
  [[ $total =~ ^[0-9]+$ && $total -ge 1572864 && $total -le 2097152 ]]
  [[ "$screen" == "Physical size: 720x1600" && "$density" == "Physical density: 320" ]]
  echo 'PASS verified compact display and guest memory budget'
fi
sleep 12
pkg=app.echo.offline.practice
ready=false
for attempt in $(seq 1 60);do
  focus=$(device shell dumpsys window | grep 'mCurrentFocus=' || true)
  if grep -Eq 'mCurrentFocus=.*([.]NexusLauncherActivity|[.]Launcher)[}]' <<< "$focus";then
    printf '%s\n' "$focus"
    ready=true
    break
  fi
  # API 32 can finish boot in Overview. Only on this disposable runner,
  # return to Home and require the normal launcher check on a later pass.
  if (( attempt % 5 == 1 )) && grep -Eq 'mCurrentFocus=.*[.]RecentsActivity[}]' <<< "$focus";then
    echo 'Returning from Recents to the launcher in the clean guest'
    device shell input keyevent KEYCODE_HOME
  fi
  sleep 2
done
$ready || { echo 'Launcher not ready on the clean VM'; exit 1; }
sleep 8
# Some clean API 35 images reconnect Wi-Fi while completing first boot.
# Reassert guest isolation only on this disposable VM. Fail closed on adb errors.
for attempt in 1 2 3 4; do
  device shell cmd connectivity airplane-mode | grep -i enabled
  routes=$(device shell ip route show table all)
  if ! grep -Eq '^default .*dev (wlan|rmnet|eth)' <<< "$routes";then break;fi
  if [[ $attempt == 4 ]];then
    echo "Unexpected default route in clean Android guest";exit 1
  fi
  device shell svc wifi disable
  device shell svc data disable
  sleep 4
done
device shell dumpsys connectivity |grep -i 'active default network' || true
echo "WebView scenario $SCENARIO"
if [[ "$SCENARIO" == signed ]];then
  if [[ "$API" == 31 ]];then
    # Older WebView versions may lose their nodes when accessibility toggles after every dump.
    # The observer instruments itself, with no app permissions, on this empty AVD only.
    get "$raw/$GITHUB_SHA/qa/android/Observe.java" Observe.java
    get "$raw/$GITHUB_SHA/qa/android/ObserveManifest.xml" ObserveManifest.xml
    mkdir observer odex
    javac -encoding UTF-8 -proc:none --release 8 -classpath "$jar" -d observer Observe.java
    "$bt/d8" --min-api 28 --lib "$jar" --output odex observer/app/echo/offline/observe/*.class
    "$bt/aapt2" link -o observer.apk --manifest ObserveManifest.xml -I "$jar"
    zip -q -j observer.apk odex/classes.dex
    "$bt/zipalign" -f 4 observer.apk ob-aligned.apk
    export QA_STORE_PASS
    QA_STORE_PASS=$(openssl rand -hex 24)
    keytool -genkeypair -alias test -keystore observer.p12 -storepass:env QA_STORE_PASS -keyalg RSA -keysize 2048 -validity 2 -dname 'CN=Temporary observer'
    "$bt/apksigner" sign --ks observer.p12 --ks-pass env:QA_STORE_PASS --v4-signing-enabled false --out ob-signed.apk ob-aligned.apk
    unset QA_STORE_PASS
    device install --no-incremental ob-signed.apk
    export ECHO_STABLE_TREE=1
  fi
  if [[ $API == 35 && "$TAG" == v2.1.0-beta.4 ]];then
    get "https://github.com/$GITHUB_REPOSITORY/releases/download/v2.1.0-beta.3/Echo-Android.apk" previous.apk
    echo "bcfb4036bf1656bb3ab2d0d413c4103e374e645ede5787863880729b02ddbb8c  previous.apk" | sha256sum -c -
    device install --no-incremental previous.apk
    device shell am start -W -n "$pkg/.Main"
    ECHO_UPGRADE=before python3 -IB entry.py
    device shell am force-stop "$pkg"
    device install --no-incremental -r Echo-Android.apk
    export ECHO_UPGRADE=after
  else
    device install --no-incremental Echo-Android.apk
  fi
  device shell am start -W -n "$pkg/.Main"
  device shell dumpsys window | grep mCurrentFocus || true
  if $test_update;then export ECHO_WEBVIEW=before;fi
  python3 -IB entry.py
  device shell am force-stop "$pkg"
  if $test_update;then
    update_provider
    unset ECHO_STABLE_TREE
    export ECHO_WEBVIEW=after
    device shell am start -W -n "$pkg/.Main"
    python3 -IB entry.py
    device shell am force-stop "$pkg"
  fi
  device shell dumpsys activity exit-info "$pkg" >exit.log
  if grep -E 'reason=(4|5|6|12) |reason=2 .*status=11' exit.log;then
    echo 'Unexpected app or renderer exit during signed test'
    exit 1
  fi
  echo 'PASS signed APK exit history'
  exit 0
fi
# Clean install on a dedicated AVD, no transition between unrelated test signatures.
if $test_update;then update_provider;fi
device install --no-incremental qa-Echo-Android.apk
device install --no-incremental qa-aligned.apk
if [[ $SCENARIO != session ]];then device shell pm grant "$pkg" android.permission.RECORD_AUDIO;fi
measure(){
  local profile=$1 count=$2 mode=$3 gap=3 n=0
  if [[ $mode == session ]];then gap=8;fi
  local limit=720
  if [[ $mode == session ]];then limit=8320;fi
  if [[ $count -lt 10 ]];then limit=275;fi
  echo "WebView test $profile, $mode ($count)"
  timeout "$limit" "$ECHO_ADB" -s "$ANDROID_SERIAL" shell am instrument -w -r -e mode "$mode" -e profile "$profile" -e count "$count" app.echo.offline.qa/.Check >"$profile.log" &
  local pid=$!
  # Android 14 WebView: do not dispatch a Binder memory dump callback inside the renderer.
  device shell dumpsys meminfo -h |grep -F -- "--local" || true
  echo "t pid renderer appPssKiB webPssKiB availableKiB appCPU webCPU" >"$profile.mem"
  while kill -0 "$pid" 2>/dev/null;do
    device shell 'pid=$(pidof app.echo.offline.practice); r=$(dumpsys activity services app.echo.offline.practice|sed -n "s/^ *app=ProcessRecord{[^ ]* \([0-9]*\):.*webview:sandboxed.*/\1/p" |head -1)
    if [ -n "$pid" ] && [ -n "$r" ]; then
       t=$(cut -d" " -f1 /proc/uptime)
       a=$(dumpsys meminfo --local "$pid"|awk "/TOTAL PSS:/{print \$3}")
       b=$(dumpsys meminfo --local "$r"|awk "/TOTAL PSS:/{print \$3}")
       avail=$(awk "/MemAvailable:/{print \$2}" /proc/meminfo)
       t1=$(ps -p "$pid" -o TIME|tail -1);t2=$(ps -p "$r" -o TIME|tail -1)
       echo "$t $pid $r $a $b $avail $t1 $t2"
    fi' >>"$profile.mem"
    if [[ $mode == session ]];then
      n=$((n+1))
      if (( n % 30 == 0 ));then grep "QA SESSION_SAMPLE" "$profile.log"|tail -1 || true;fi
    fi
    sleep "$gap"
  done
  wait "$pid" || { echo "Instrumented test did not finish";tail -12 "$profile.log";exit 1; }
  grep -E 'QA (boot|start|end|demo|history|released|mic|endpoint|layout|profile)|INSTRUMENTATION_RESULT' "$profile.log" || true
  grep -q 'stream=PASS' "$profile.log" || { tail -12 "$profile.log";exit 1; }
  if [[ $mode == session ]];then
    grep 'QA SESSION_PASS' "$profile.log"
    python3 -IB duration.py
    return
  fi
  if [[ $mode == snr15 ]];then
    python3 -IB score.py "$profile.log" voices "$count" --snr15
  else
    python3 -IB score.py "$profile.log" voices "$count"
  fi
}
if [[ $SCENARIO == session ]];then
  measure session 400 session
  timeout 145 "$ECHO_ADB" -s "$ANDROID_SERIAL" shell am instrument -w -r -e mode reopen app.echo.offline.qa/.Check | tee reopen.log
  grep -q 'QA SESSION_RELOAD PASS' reopen.log
  grep -q 'stream=PASS' reopen.log
  device shell cmd connectivity airplane-mode |grep -i enabled
  device shell dumpsys activity exit-info "$pkg" >exit.log
  if grep -E 'reason=(4|5|6|12) |reason=2 .*status=11' exit.log;then exit 1;fi
  echo 'PASS full session and exit history'
  exit 0
fi
if [[ $API == 35 ]];then
  measure shipped 48 mic
else
  measure shipped 48 idle
fi
if [[ "$TAG" == v2.1.0-beta.4 ]];then
  # Separate run so the intentional renderer shutdown cannot affect the timing samples.
  timeout 230 "$ECHO_ADB" -s "$ANDROID_SERIAL" shell am instrument -w -r -e mode recovery -e movie true app.echo.offline.qa/.Check | tee recovery.log
  grep -q 'QA recovery PASS' recovery.log
  grep -q 'QA rotation PASS' recovery.log
  grep -q 'QA movie PASS' recovery.log
  grep -q 'stream=PASS' recovery.log
fi
if [[ $small != 1 && $STAGE == public && $API == 35 && $TAG == v2.1.0-beta.4 ]];then
  echo "Additional 15 dB speech test"
  measure snr15 48 snr15
fi
