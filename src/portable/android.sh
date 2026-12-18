set -eu
cp portable/{Main.java,Sign.java,AndroidManifest.xml} "$1/"
mkdir -p "$1/res/drawable"
cp portable/icon.xml "$1/res/drawable/"
cd "$1"
export PATH=$(echo "$PWD"/zulu*/Contents/Home/bin):$PATH
mkdir -p classes dex
javac -proc:none --release 8 -classpath android.jar -d classes Main.java
java -Xmx512m -cp r8.jar com.android.tools.r8.D8 --min-api 28 --lib android.jar --output dex classes/app/echo/offline/practice/*.class
./aapt2 compile --dir res -o res.zip
./aapt2 link res.zip -o unsigned.apk --manifest AndroidManifest.xml -I android.jar -A site -0 gz
zip -j -q unsigned.apk dex/classes.dex
umask 077
KEYS="$HOME/Library/Application Support/EchoEnglish/AndroidBetaSigning"
if [ -f "$KEYS/beta.p12" ]; then cp "$KEYS"/beta.{p12,secret} .; fi
if [ ! -f beta.p12 ];then
 openssl rand -hex 32 > beta.secret
 export ECHO_PASS=$(cat beta.secret)
 keytool -genkeypair -alias echo -keystore beta.p12 -storepass:env ECHO_PASS -keyalg RSA -keysize 3072 -validity 3650 -dname 'CN=Echo Offline Local Beta'
fi
export ECHO_PASS=$(cat beta.secret)
javac -proc:none -classpath sign.jar Sign.java
java -Xmx512m -cp .:sign.jar Sign
./aapt2 dump badging Echo.apk | head -9
