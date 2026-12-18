package app.echo.offline.practice;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import java.util.*;
import java.io.*;
public final class Main extends Activity {
 static final String ORIGIN="https://appassets.androidplatform.net/";
 static final String MIC=android.Manifest.permission.RECORD_AUDIO;
 WebView web;
 PermissionRequest pending;
 ValueCallback<Uri[]> file;
 protected void onCreate(Bundle state){
  super.onCreate(state);
  web=new WebView(this);
  web.setOnApplyWindowInsetsListener((v,i)->{v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());return i.consumeSystemWindowInsets();});
  setContentView(web);
  WebSettings s=web.getSettings();
  s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);
  s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setBlockNetworkLoads(true);
  s.setMediaPlaybackRequiresUserGesture(false);
  web.setWebViewClient(new WebViewClient(){
   public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest req){return true;}
   public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest req){
    String url=req.getUrl().toString();
    if(url.startsWith(ORIGIN)){
     String name=url.substring(ORIGIN.length());
     if(name.matches("index[.]html|style[.]css|(worker|local|vosk|browser|ui|mic)[.]js|model[.]tar[.]gz|LICENSE|NOTICE")){
      String type=name.endsWith(".js")?"application/javascript":name.endsWith(".html")?"text/html":name.endsWith(".css")?"text/css":"application/octet-stream";
      Map<String,String> h=new HashMap<>();
      h.put("Content-Security-Policy",name.equals("worker.js")?"default-src 'none'; script-src 'unsafe-eval'; connect-src 'self'":"default-src 'self'; media-src blob: 'self'; object-src 'none'; base-uri 'none'; form-action 'none'");
      try{return new WebResourceResponse(type,null,200,"OK",h,getAssets().open(name));}catch(IOException ignored){}
     }
    }
    return new WebResourceResponse("text/plain","utf-8",403,"Denied",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
   }
  });
  web.setWebChromeClient(new WebChromeClient(){
   public void onPermissionRequest(PermissionRequest r){
    if(pending!=null||!ORIGIN.equals(r.getOrigin().toString())||!Arrays.asList(r.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)){r.deny();return;}
    if(checkSelfPermission(MIC)==PackageManager.PERMISSION_GRANTED)r.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
    else{pending=r;requestPermissions(new String[]{MIC},1);}
   }
   public void onPermissionRequestCanceled(PermissionRequest r){if(pending==r)pending=null;}
   public boolean onShowFileChooser(WebView w,ValueCallback<Uri[]> cb,FileChooserParams params){
    if(file!=null)file.onReceiveValue(null);
    file=cb;
    Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_LOCAL_ONLY,true);
    try{startActivityForResult(i,2);}catch(Exception e){file=null;cb.onReceiveValue(null);}
    return true;
   }
  });
  web.loadUrl(ORIGIN+"index.html");
 }
 public void onRequestPermissionsResult(int n,String[] p,int[] g){
  if(n==1&&pending!=null){
   if(g.length==1&&g[0]==0)pending.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});else pending.deny();
   pending=null;
  }
 }
 protected void onActivityResult(int n,int rc,Intent data){
  if(n==2&&file!=null){
   Uri u=rc==RESULT_OK&&data!=null?data.getData():null;
   file.onReceiveValue(u!=null&&"content".equals(u.getScheme())?new Uri[]{u}:null);file=null;
  }
 }
 public void onBackPressed(){web.evaluateJavascript("document.querySelector('dialog[open]')?(document.querySelector('dialog[open]').close(),true):!document.getElementById('room').hidden?(document.getElementById('back').click(),true):false",v->{if(!"true".equals(v))moveTaskToBack(true);});}
 protected void onPause(){web.evaluateJavascript("if(typeof leave==='function')leave()",null);web.onPause();super.onPause();}
 protected void onResume(){super.onResume();web.onResume();}
 protected void onDestroy(){web.destroy();super.onDestroy();}
}
