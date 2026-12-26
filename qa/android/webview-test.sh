# Sourced by hosted.sh on an empty, disposable API 31 Google APIs test runner.
# No component from these images is included in Echo or uploaded as a test artifact.
[[ "$GITHUB_ACTIONS" == true && "$RUNNER_OS" == Linux && "$API" == 31 && "$ANDROID_SERIAL" == emulator-5554 ]]
wv=com.google.android.webview
sourceVersion=120.0.6099.193
stockVersion=91.0.4472.114
snapshot_provider(){
  local serial=$1 version=$2 file=$3 paths path digest
  [[ "$serial" =~ ^emulator-555(4|6)$ ]]
  "$ECHO_ADB" -s "$serial" shell dumpsys webviewupdate |grep -F "Current WebView package (name, version): ($wv, $version)"
  paths=$("$ECHO_ADB" -s "$serial" shell pm path "$wv"| tr -d '\r')
  path=${paths#package:}
  # Some Google APIs images ship the active provider as a preinstalled update.
  local stock='^/(system/)?(product|system|system_ext)/(priv-)?app/[-a-zA-Z0-9_]+/[-a-zA-Z0-9._]+[.]apk$'
  local preloaded='^/data/app/~~[-a-zA-Z0-9_=]+/com[.]google[.]android[.]webview-[-a-zA-Z0-9_=]+/(WebViewGoogle|base)[.]apk$'
  [[ "$path" =~ $stock || "$path" =~ $preloaded ]] || { echo 'Unexpected system WebView package path'; return 1; }
  "$ECHO_ADB" -s "$serial" pull "$path" "$file.apk"
  "$bt/aapt2" dump badging "$file.apk" > "$file.info"
  grep -F "package: name='$wv'" "$file.info" | grep -F "versionName='$version'"
  "$bt/apksigner" verify --print-certs "$file.apk" > "$file.signature"
  digest=$(awk '/^Signer #1 certificate SHA-256 digest: /{print $NF}' "$file.signature")
  [[ "$digest" =~ ^[a-f0-9]{64}$ ]]
  echo "$digest" > "$file.cert"
}
prepare_provider(){
  local donor="$ANDROID_AVD_HOME/echo_source.avd" donor_image="system-images;android-32;google_apis;x86_64"
  "$tools/sdkmanager" --install "$donor_image" </dev/null >source-sdk.log || { tail -8 source-sdk.log;return 1; }
  echo no | "$tools/avdmanager" create avd -n echo_source -k "$donor_image" --device pixel_6 -p "$donor"
  printf 'avd.ini.encoding=UTF-8\npath=%s\ntarget=android-32\n' "$donor" > "$ANDROID_AVD_HOME/echo_source.ini"
  "$ANDROID_HOME/emulator/emulator" -avd echo_source -port 5556 -gpu swiftshader -no-snapshot -no-window -no-boot-anim -no-audio -cores 2 -memory 2048 >source-boot.log 2>&1 &
  source_pid=$!
  trap 'timeout -k 2 12 "$ECHO_ADB" -s emulator-5556 emu kill || true' EXIT
  for i in $(seq 1 120);do
    kill -0 "$source_pid" || { tail -10 source-boot.log;return 1; }
    if timeout -k 1 4 "$ECHO_ADB" -s emulator-5556 shell getprop sys.boot_completed 2>/dev/null|grep -q '^1';then break;fi
    sleep 2
  done
  timeout -k 1 5 "$ECHO_ADB" -s emulator-5556 shell getprop sys.boot_completed |grep -q '^1'
  "$ECHO_ADB" -s emulator-5556 shell getprop ro.build.version.sdk |grep -x 32
  snapshot_provider emulator-5556 "$sourceVersion" updated
  "$ECHO_ADB" -s emulator-5556 emu kill
  wait "$source_pid" || true
  trap - EXIT
}
update_provider(){
  device shell getprop ro.build.version.sdk |grep -x 31
  snapshot_provider "$ANDROID_SERIAL" "$stockVersion" stock
  cmp stock.cert updated.cert
  echo 'Verified matching provider signing certificates'
  device install --no-incremental -r updated.apk
  sleep 8
  device shell getprop ro.build.version.sdk |grep -x 31
  device shell dumpsys webviewupdate |grep -F "Current WebView package (name, version): ($wv, $sourceVersion)"
  device shell cmd connectivity airplane-mode |grep -i enabled
  if device shell ip route show table all |grep -E '^default .*dev (wlan|rmnet|eth)';then exit 1;fi
  echo 'PASS updated only the system WebView on a disposable offline Android 12 AVD'
}
