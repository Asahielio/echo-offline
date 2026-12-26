package app.echo.offline.practice;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.view.*;
import android.widget.FrameLayout;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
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
  setContentView(host);
  host.requestApplyInsets();
  openPractice(host);
 }
 private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
 private TextView label(String text,int size,int color){
  TextView t=new TextView(this);
  t.setText(text);t.setTextSize(size);t.setTextColor(color);t.setLineSpacing(dp(3),1f);
  return t;
 }
 private void showRecovery(FrameLayout host,boolean crashed){
  // A damaged renderer must never trigger an automatic reload loop.
  ScrollView page=new ScrollView(this);
  page.setFillViewport(true);
  LinearLayout box=new LinearLayout(this);
  box.setOrientation(LinearLayout.VERTICAL);
  box.setGravity(Gravity.CENTER_VERTICAL);
  box.setPadding(dp(24),dp(24),dp(24),dp(24));
  TextView brand=label("Echo  ·  英语跟读",14,0xff506660);
  TextView title=label(crashed?"练习页意外关闭":"练习页已暂停",26,0xff192d29);
  title.setTypeface(null,android.graphics.Typeface.BOLD);
  title.setAccessibilityHeading(true);
  title.setPadding(0,dp(12),0,dp(10));
  TextView hint=label("已保存的记录可以重新打开查看，未保存的录音可能丢失。若反复出现，请先关闭其他应用，或更新系统 WebView。",16,0xff354b45);
  hint.setPadding(0,0,0,dp(22));
  Button retry=new Button(this);
  retry.setText("重新打开练习页");
  retry.setTag("echo-retry");
  retry.setTextColor(0xffffffff);
  retry.setMinHeight(dp(52));
  retry.setBackgroundTintList(android.content.res.ColorStateList.valueOf(0xff192d29));
  retry.setOnClickListener(v->{
   if(web==null&&resumed&&!isFinishing()&&!isDestroyed()){
    v.setEnabled(false);
    openPractice(host);
   }
  });
  Button close=new Button(this,null,android.R.attr.borderlessButtonStyle);
  close.setText("退出");close.setMinHeight(dp(48));close.setTextColor(0xff192d29);
  close.setOnClickListener(v->finish());
  box.addView(brand);box.addView(title);box.addView(hint);
  box.addView(retry,-1,-2);box.addView(close,-1,-2);
  page.addView(box,-1,-2);
  page.addOnLayoutChangeListener((v,l,t,r,b,oldL,oldT,oldR,oldB)->{
   int inset=Math.max(0,(r-l-dp(490))/2);
   if(v.getPaddingLeft()!=inset)v.setPadding(inset,0,inset,0);
  });
  host.addView(page,new FrameLayout.LayoutParams(-1,-1));
  title.announceForAccessibility(title.getText());
 }
 private void openPractice(FrameLayout host){
  host.removeAllViews();
  web=new WebView(this);
  host.addView(web,new FrameLayout.LayoutParams(-1,-1));
  WebSettings s=web.getSettings();
  s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);
  s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setBlockNetworkLoads(true);
  s.setMediaPlaybackRequiresUserGesture(false);
  web.setWebViewClient(new WebViewClient(){
   public boolean onRenderProcessGone(WebView v,RenderProcessGoneDetail d){
    if(v!=web)return true;
    web=null;
    cancelPermission();
    if(file!=null){ValueCallback<Uri[]> old=file;file=null;old.onReceiveValue(null);}
    if(v.getParent() instanceof ViewGroup)((ViewGroup)v.getParent()).removeView(v);
    v.destroy();
    if(!isFinishing()&&!isDestroyed())showRecovery(host,d.didCrash());
    return true;
   }
   public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest req){return true;}
   public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest req){
    String url=req.getUrl().toString();
    if(url.startsWith(ORIGIN)){
     String name=url.substring(ORIGIN.length());
     if(name.matches("index[.]html|style[.]css|(worker|local|browser|ui|mic)[.]js|tokens[.]json|ort[.]wasm[.]min[.]mjs|ort-wasm-simd-threaded[.](mjs|wasm)|(encoder_model|decoder_model_merged)_quantized[.]onnx|line[0-9][.]wav|LICENSE|NOTICE|GO-LICENSE")){
      String type=name.endsWith(".wasm")?"application/wasm":name.endsWith(".json")?"application/json":(name.endsWith(".js")||name.endsWith(".mjs"))?"application/javascript":name.endsWith(".html")?"text/html":name.endsWith(".css")?"text/css":name.endsWith(".wav")?"audio/wav":"application/octet-stream";
      Map<String,String> h=new HashMap<>();
      h.put("X-Content-Type-Options","nosniff");
      h.put("Content-Security-Policy",name.equals("worker.js")?"default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'":"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; media-src blob: 'self'; object-src 'none'; base-uri 'none'; form-action 'none'");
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
