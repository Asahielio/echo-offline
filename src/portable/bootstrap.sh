# Use only reviewed artifacts listed in dependencies.sha256, in an isolated work directory.
set -eu
work=$1
manifest="$PWD/portable/dependencies.sha256"
cd "$work"
shasum -a 256 -c "$manifest"
tar xzf java.tar.gz
unzip -oq aapt.jar aapt2
chmod +x aapt2
unzip -q go3.zip
mv golang.org/toolchain* go
chmod +x go/bin/* go/pkg/tool/*/*
find go/src -name _go.mod -exec sh -c 'cp "$1" "${1%_go.mod}go.mod"' _ {} \;
tar xOf vosk.tgz package/dist/vosk.js >vosk.js
unzip -q model.zip
mv vosk-model-small-en-us-0.15 model
COPYFILE_DISABLE=1 tar czf model.tar.gz model
