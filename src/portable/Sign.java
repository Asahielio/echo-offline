import com.android.apksig.*;
import java.io.*;
import java.security.*;
import java.security.cert.X509Certificate;
import java.util.*;
class Sign{
 public static void main(String[] args)throws Exception{
  KeyStore store=KeyStore.getInstance("PKCS12");
  char[] pass=System.getenv("ECHO_PASS").toCharArray();
  try(InputStream in=new FileInputStream("beta.p12")){store.load(in,pass);}
  ApkSigner.SignerConfig signer=new ApkSigner.SignerConfig.Builder("echo",(PrivateKey)store.getKey("echo",pass),Collections.singletonList((X509Certificate)store.getCertificate("echo"))).build();
  File out=new File("Echo.apk");
  new ApkSigner.Builder(Collections.singletonList(signer)).setInputApk(new File("unsigned.apk")).setOutputApk(out).setV1SigningEnabled(false).setV2SigningEnabled(true).setV3SigningEnabled(true).build().sign();
  ApkVerifier.Result r=new ApkVerifier.Builder(out).build().verify();
  if(!r.isVerified())throw new Exception(r.getErrors().toString());
  System.out.println("Verified v2="+r.isVerifiedUsingV2Scheme()+" v3="+r.isVerifiedUsingV3Scheme());
 }
}
