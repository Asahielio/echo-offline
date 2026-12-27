#!/bin/bash
# Disposable CI profile. Requires the reviewed, pinned browser driver and a local Chrome installation.
set -euo pipefail
test -x "$1"
test "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleVersion' "$(dirname "$1")/../Info.plist")" = 218
node qa/pcm.cjs
node qa/cues.cjs
node qa/dialogue.cjs
node qa/negation.cjs
node qa/speech.cjs
python3 -IBS qa/recheck.py
node qa/save.cjs
node --unhandled-rejections=strict qa/lifecycle.cjs
archive="$RUNNER_TEMP/driver.tgz"
curl -q -fsSL --proto '=https' --retry 3 https://registry.npmjs.org/playwright-core/-/playwright-core-1.56.1.tgz -o "$archive"
echo "86eb6b6b29f29f7d45f8189f99ef8fb3d56ae7d84ab940b3ec7d640ce701b3eda81a0b8a9164d4e746c15abb73df83945a6230a414d60f16913d7ac85e482f99  $archive" | shasum -a 512 -c -
mkdir -p node_modules/playwright-core
tar xzf "$archive" --strip-components 1 -C node_modules/playwright-core
python3 -IB qa/fixtures.py qa/fixtures/test-clean-48.zip voices
cp qa/fixtures/echo-dialogue.mp4 echo-dialogue.mp4
ECHO_MOVIE=1 ECHO_TARGET="$TAG" ECHO_CASES=48 node qa/desktop.cjs "$1"
python3 -IB qa/score.py qa-output.log voices 48
