package app.echo.offline.practice;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.view.*;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.webkit.*;
import java.util.*;
import java.io.*;
public final class Main extends Activity {
 static final String ORIGIN="https://appassets.androidplatform.net/";
 static final String MIC=android.Manifest.permission.RECORD_AUDIO;
 WebView web;
 PermissionRequest pending;
 boolean resumed,allowWhenResumed;
 ValueCallback<Uri[]> file;
 protected void onCreate(Bundle state){
  super.onCreate(state);
  // Android 15 draws behind system bars. Apply insets to the host, since
  // WebView draws its page independently of its own padding.
  FrameLayout host=new FrameLayout(this);
  host.setBackgroundColor(0xfff6f6f0);
  Window window=getWindow();
  if(Build.VERSION.SDK_INT>=30){
   window.setDecorFitsSystemWindows(false);
   host.post(()->{if(host.isAttachedToWindow()&&host.getWindowInsetsController()!=null)host.getWindowInsetsController().setSystemBarsAppearance(
     WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS|WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS,
     WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS|WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);});
   host.setOnApplyWindowInsetsListener((v,i)->{
    android.graphics.Insets safe=i.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
    v.setPadding(safe.left,safe.top,safe.right,safe.bottom);
    return WindowInsets.CONSUMED;
   });
  }else{
   window.setStatusBarColor(0xfff6f6f0);
   window.setNavigationBarColor(0xfff6f6f0);
   window.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
  }
  web=new WebView(this);
  host.addView(web,new FrameLayout.LayoutParams(-1,-1));
  setContentView(host);
  host.requestApplyInsets();
  WebSettings s=web.getSettings();
  s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);
  s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setBlockNetworkLoads(true);
  s.setMediaPlaybackRequiresUserGesture(false);
  web.setWebViewClient(new WebViewClient(){
   public boolean onRenderProcessGone(WebView v,RenderProcessGoneDetail d){
    cancelPermission();
    if(v.getParent() instanceof ViewGroup)((ViewGroup)v.getParent()).removeView(v);
    v.destroy();web=null;
    Toast.makeText(Main.this,"练习页已关闭，正在重新打开。未保存的练习可能丢失。",Toast.LENGTH_LONG).show();
    recreate();
    return true;
   }
   public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest req){return true;}
   public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest req){
    String url=req.getUrl().toString();
    if(url.startsWith(ORIGIN)){
     String name=url.substring(ORIGIN.length());
     if(name.matches("index[.]html|style[.]css|(worker|local|vosk|browser|ui|mic)[.]js|model[.]tar[.]gz|line[0-9][.]wav|LICENSE|NOTICE|GO-LICENSE")){
      String type=name.endsWith(".js")?"application/javascript":name.endsWith(".html")?"text/html":name.endsWith(".css")?"text/css":name.endsWith(".wav")?"audio/wav":"application/octet-stream";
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
    if(!resumed||pending!=null||!ORIGIN.equals(r.getOrigin().toString())||!Arrays.asList(r.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)){r.deny();return;}
    if(checkSelfPermission(MIC)==PackageManager.PERMISSION_GRANTED)r.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
    else{pending=r;requestPermissions(new String[]{MIC},1);}
   }
   public void onPermissionRequestCanceled(PermissionRequest r){if(pending==r){pending=null;allowWhenResumed=false;}}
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
  super.onRequestPermissionsResult(n,p,g);
  if(n==1&&pending!=null){
   if(g.length==1&&g[0]==PackageManager.PERMISSION_GRANTED){allowWhenResumed=true;finishPermission();}
   else cancelPermission();
  }
 }
 private void finishPermission(){
  if(!resumed||pending==null||!allowWhenResumed)return;
  PermissionRequest r=pending;pending=null;allowWhenResumed=false;
  if(checkSelfPermission(MIC)==PackageManager.PERMISSION_GRANTED)
    r.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
  else r.deny();
 }
 private void cancelPermission(){
  PermissionRequest r=pending;pending=null;allowWhenResumed=false;
  if(r!=null)r.deny();
 }
 protected void onActivityResult(int n,int rc,Intent data){
  if(n==2&&file!=null){
   Uri u=rc==RESULT_OK&&data!=null?data.getData():null;
   file.onReceiveValue(u!=null&&"content".equals(u.getScheme())?new Uri[]{u}:null);file=null;
  }
 }
 public void onBackPressed(){
  if(web==null){super.onBackPressed();return;}
  web.evaluateJavascript("typeof echoBack==='function'&&echoBack()",v->{
   if(!"true".equals(v)&&resumed)moveTaskToBack(true);
  });
 }
 private void suspend(){
  if(web==null)return;
  web.evaluateJavascript("if(typeof leave==='function')leave();if(typeof releaseLocal==='function')releaseLocal()",null);
  web.onPause();
 }
 protected void onPause(){
  resumed=false;
  // A microphone permission sheet pauses the activity without hiding the page.
  if(pending==null)suspend();
  super.onPause();
 }
 protected void onStop(){
  cancelPermission();suspend();super.onStop();
 }
 protected void onResume(){
  super.onResume();resumed=true;if(web!=null)web.onResume();finishPermission();
 }
 public void onTrimMemory(int level){
  super.onTrimMemory(level);
  if(web!=null&&level>=TRIM_MEMORY_RUNNING_LOW)
   web.evaluateJavascript("if(typeof cancelLocal!=='undefined'&&!cancelLocal)releaseLocal()",null);
 }
 protected void onDestroy(){
  cancelPermission();
  if(file!=null){file.onReceiveValue(null);file=null;}
  if(web!=null){if(web.getParent() instanceof ViewGroup)((ViewGroup)web.getParent()).removeView(web);web.destroy();web=null;}
  super.onDestroy();
 }
}
