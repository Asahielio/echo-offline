package app.echo.offline.qa;
import android.app.*;
import android.content.*;
import android.os.*;
import android.view.*;
import android.webkit.*;
import org.json.*;
import java.io.*;
import java.util.concurrent.*;
public final class Check extends Instrumentation {
    WebView web;
    Bundle args;
    String stage="cold launch";
    public void onCreate(Bundle b){super.onCreate(b);args=b;start();}
    WebView find(View v){
        if(v instanceof WebView)return (WebView)v;
        if(v instanceof ViewGroup){
            ViewGroup g=(ViewGroup)v;
            for(int i=0;i<g.getChildCount();i++){
                WebView w=find(g.getChildAt(i));if(w!=null)return w;
            }
        }
        return null;
    }
    String js(String s)throws Exception{
        ArrayBlockingQueue<String> q=new ArrayBlockingQueue<>(1);
        web.post(()->web.evaluateJavascript(s,x->q.offer(x==null?"null":x)));
        String x=q.poll(20,TimeUnit.SECONDS);
        if(x==null)throw new IOException("WebView stalled at "+stage);
        return x;
    }
    String waitJS(String test,int seconds)throws Exception{
        long limit=SystemClock.elapsedRealtime()+1000L*seconds;
        while(SystemClock.elapsedRealtime()<limit){
            String s=js(test);if(!s.equals("null")&&!s.equals("false")&&!s.equals("undefined"))return s;
            SystemClock.sleep(160);
        }
        throw new IOException("Timeout: "+test+" / "+js("document.querySelector('#status')?.textContent"));
    }
    void note(String s){Bundle b=new Bundle();b.putString("stream","QA "+s+"\n");sendStatus(0,b);}
    byte[] read(String file)throws Exception{
        try(InputStream f=getContext().getAssets().open(file);ByteArrayOutputStream b=new ByteArrayOutputStream()){
            byte[] a=new byte[16384];int n;while((n=f.read(a))!=-1)b.write(a,0,n);
            return b.toByteArray();
        }
    }
    void check(String s)throws Exception{
        if(!"true".equals(js(s)))throw new IOException("Failed "+s);
    }
    void sample(String key,String script,int timeout)throws Exception{
        String voice=android.util.Base64.encodeToString(read(key+".flac"),android.util.Base64.NO_WRAP);
        js("window.qaDone=null;qaSample('"+voice+"',"+script+").then(v=>qaDone=v,e=>qaDone={error:String(e)});true");
        String res=waitJS("window.qaDone",timeout);
        note("row "+key+" "+res);
        if(res.contains("\"error\""))throw new IOException(res);
    }
    // Test-only worker context check on a fresh emulator. No files or network resources are read.
    void workerPolicy()throws Exception{
        WebViewClient[] owner=new WebViewClient[1];
        runOnMainSync(()->owner[0]=web.getWebViewClient());
        WebViewClient previous=owner[0];
        final String base="https://appassets.androidplatform.net/";
        runOnMainSync(()->web.setWebViewClient(new WebViewClient(){
            public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest r){
                String url=r.getUrl().toString();
                boolean html=url.equals(base+"qa-frame.html");
                if(!html&&!url.equals(base+"qa-worker.js"))return previous.shouldInterceptRequest(view,r);
                String policy="default-src 'none'; script-src 'unsafe-eval'; worker-src 'self'; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'";
                String body=html?"<!doctype html><title>Test</title>":
                    "const x={};try{x.bind=(new Function('return 23'))()===23}catch(e){x.bind=e.name}"+
                    "try{new WebAssembly.Module(new Uint8Array([0,97,115,109,1,0,0,0]));x.wasm=true}catch(e){x.wasm=e.name}"+
                    "postMessage(x);";
                return new WebResourceResponse(html?"text/html":"application/javascript","UTF-8",200,"OK",
                    java.util.Collections.singletonMap("Content-Security-Policy",policy),
                    new ByteArrayInputStream(body.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
            }
        }));
        try{
            js("window.qaPolicy={};window.qaFrame=document.createElement('iframe');qaFrame.hidden=true;qaFrame.src='/qa-frame.html';"+
               "qaFrame.onload=()=>qaPolicy.frameReady=true;document.body.append(qaFrame);true");
            SystemClock.sleep(1200);
            js("for(const framed of [false,true]) for(const type of ['classic','module']){"+
               "const k=(framed?'frame-':'page-')+type;try{const child=framed?qaFrame.contentWindow:window;"+
               "const w=new child.Worker('/qa-worker.js',{type});w.onmessage=e=>{qaPolicy[k]=e.data;w.terminate()};"+
               "w.onerror=e=>{qaPolicy[k]='worker-error';w.terminate()}}catch(e){qaPolicy[k]=String(e)}}true");
            SystemClock.sleep(3200);
            note("policy "+js("qaPolicy"));
            note("selected "+js("(()=>{const Native=window.Worker;"+
                 "for(const key of ['page-classic','page-module','frame-classic','frame-module']){"+
                 "if(qaPolicy[key]?.wasm!==true||qaPolicy[key]?.bind!==true)continue;"+
                 "const [realm,type]=key.split('-');const W=realm==='page'?Native:qaFrame.contentWindow.Worker;"+
                 "window.Worker=function(url,options){if(url!=='/worker.js')return new Native(url,options);return new W(url,{type})};return key"+
                 "}return 'none'})()"));
        }finally{runOnMainSync(()->web.setWebViewClient(previous));}
    }
    volatile boolean patched;
    // One test-only override. The production APK and stored language model are never modified.
    void compact(){
        WebViewClient app=web.getWebViewClient();
        web.setWebViewClient(new WebViewClient(){
            public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest request){
                WebResourceResponse r=app.shouldInterceptRequest(v,request);
                if(!"/worker.js".equals(request.getUrl().getPath()))return r;
                try(InputStream in=r.getData();ByteArrayOutputStream b=new ByteArrayOutputStream()){
                    byte[] buf=new byte[65536];int n;while((n=in.read(buf))!=-1)b.write(buf,0,n);
                    String js=b.toString("UTF-8");
                    String marker="this.model = new this.Vosk.Model(modelPath);";
                    if(!js.contains(marker))throw new IOException("Worker version mismatch");
                    String config="const confPath=modelPath+'/conf/model.conf';"+
                        "const original=this.Vosk.FS.readFile(confPath,{encoding:'utf8'});"+
                        "if(!original.includes('--max-active=3000'))throw Error('Unexpected model');"+
                        "this.Vosk.FS.writeFile(confPath,original.replace('--max-active=3000','--max-active=1350')"+
                        ".replace('--beam=10.0','--beam=8.0').replace('--lattice-beam=2.0','--lattice-beam=1.8'));";
                    r.setData(new ByteArrayInputStream(js.replace(marker,config+marker).getBytes("UTF-8")));
                    patched=true;return r;
                }catch(IOException e){throw new RuntimeException(e);}
            }
        });
    }
    // Run only in the disposable test copy, never in an installed user's app.
    void checkRecovery(Activity activity)throws Exception{
        stage="renderer recovery";
        waitJS("log.length>0 && log[0].audio && log[0].vocab==='qa check'",12);
        boolean[] result=new boolean[1];
        View root=activity.getWindow().getDecorView();
        runOnMainSync(()->{
            WebViewRenderProcess renderer=web.getWebViewRenderProcess();
            result[0]=renderer!=null&&renderer.terminate();
        });
        if(!result[0])throw new IOException("Could not simulate WebView termination");
        long limit=SystemClock.elapsedRealtime()+15000;
        do{
            SystemClock.sleep(150);
            runOnMainSync(()->result[0]=find(root)==null && root.findViewWithTag("echo-retry")!=null);
        }while(!result[0]&&SystemClock.elapsedRealtime()<limit);
        if(!result[0])throw new IOException("Missing native recovery controls");
        SystemClock.sleep(4500);
        WebView original=web;
        runOnMainSync(()->{
            View retry=root.findViewWithTag("echo-retry");
            result[0]=!activity.isDestroyed() && find(root)==null && retry!=null && retry.isShown() && retry.performClick();
            web=find(root);
        });
        if(!result[0]||web==null||web==original)throw new IOException("Unexpected reload or retry failure");
        waitJS("document.querySelector('#shelf button')!=null",35);
        waitJS("log.length>0 && log[0].audio && log[0].vocab==='qa check'",12);
        js("$('journal').click()");
        waitJS("!!document.querySelector('#entries article')",12);
        note("recovery PASS stopped renderer, waited for explicit retry, new view and retained history");
        stage="rotation";
        js("$('today').click()");
        waitJS("!$('home').hidden",8);
        js("$('start').click()");
        waitJS("!$('room').hidden && !!$('en').textContent",10);
        js("window.beforeRotate=$('en').textContent");
        runOnMainSync(()->activity.setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE));
        waitJS("innerWidth>innerHeight",16);
        for(int i=0;i<2;i++){
            if(i==1){
                runOnMainSync(()->activity.setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_PORTRAIT));
                waitJS("innerWidth<innerHeight",16);
            }
            SystemClock.sleep(800);
            check("document.documentElement.scrollWidth<=innerWidth+1 && !$('room').hidden && window.beforeRotate===$('en').textContent");
            js("$('record').scrollIntoView({block:'center'})");
            waitJS("(()=>{const b=$('record').getBoundingClientRect();return b.left>=0 && b.right<=innerWidth+1 && b.top>=-1 && b.bottom<=innerHeight+1 && b.height>=40})()",10);
            note("layout rotated "+js("[innerWidth, innerHeight, $('record').getBoundingClientRect().height]"));
        }
        note("rotation PASS preserved lesson text and record control in both orientations");
    }
    void checkMovie()throws Exception{
        stage="MP4 and VTT";
        js(new String(read("movie.js"), "UTF-8"));
        String b64=android.util.Base64.encodeToString(read("echo-dialogue.mp4"),android.util.Base64.NO_WRAP);
        js("window.movieResult=null;qaMovie('"+b64+"').then(r=>movieResult=r,e=>movieResult={error:String(e)});true");
        String result=waitJS("window.movieResult",70);
        if(!new JSONObject(result).optBoolean("paused"))throw new IOException(result);
        note("movie PASS "+result);
    }
    public void onStart(){
        Bundle end=new Bundle();
        try{
            Intent intent=getTargetContext().getPackageManager().getLaunchIntentForPackage("app.echo.offline.practice");
            Activity activity=startActivitySync(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            runOnMainSync(()->web=find(activity.getWindow().getDecorView()));
            if(web==null)throw new IOException("Missing webview");
            waitJS("document.querySelector('#shelf button')!=null",60);
            note("boot "+js("[innerWidth,innerHeight,!!navigator.mediaDevices,typeof AudioWorkletNode,typeof speechSynthesis,typeof WebAssembly,window.isSecureContext]"));
            if(args.getString("mode","").equals("recovery")){
                checkRecovery(activity);
                if(args.getString("movie","").equals("true"))checkMovie();
                end.putString("stream","PASS\n");finish(Activity.RESULT_OK,end);return;
            }
            if(Build.VERSION.SDK_INT==31)workerPolicy();
            String profile=args.getString("profile","shipped");
            if(profile.equals("compact"))runOnMainSync(()->compact());
            runOnMainSync(()->{
                int[] p=new int[2];web.getLocationOnScreen(p);
                note("layout top="+p[1]+" height="+web.getHeight()+" window="+activity.getWindow().getDecorView().getHeight());
            });
            stage="check insets";
            boolean current="true".equals(js("!!document.getElementById('importTake')"));
            if(current) {
                int[] position=new int[3];
                runOnMainSync(()->{
                    int[] xy=new int[2];web.getLocationOnScreen(xy);
                    position[0]=xy[1];position[1]=xy[1]+web.getHeight();
                    position[2]=activity.getWindow().getDecorView().getHeight();
                });
                if(position[0]<=0||position[1]>=position[2])throw new IOException("System bar occludes WebView");
            }
            stage="load test helpers";
            js(new String(read("sample.js"),"UTF-8"));
            stage="enter lesson";
            js("$('start').click()");waitJS("!$('room').hidden",6);
            if("true".equals(js("!!document.getElementById('importTake')"))){
                stage="play bundled example";
                check("document.documentElement.scrollWidth<=innerWidth+1");
                js("$('speed').value='.8';$('listen').click()");
                waitJS("!!activeAudio&&activeAudio.currentTime>0&&activeAudio.playbackRate===.8",8);
                waitJS("!activeAudio&&$('status').textContent==='播放结束'",10);
                js("$('speed').value='1'");
                note("demo offline playback 0.8x PASS");
            }
            String mode=args.getString("mode","short");
            int count=Integer.parseInt(args.getString("count","3"));
            JSONArray cases=new JSONArray(new String(read("cases.json"),"UTF-8"));
            if(mode.equals("mic")){
                js("window.qaGet=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async c=>{try{let s=await qaGet(c);window.qaMic='opened';return s}catch(e){window.qaMic=String(e);throw e}};$('record').click()");
                SystemClock.sleep(1800);note("mic "+js("[window.qaMic,$('status').textContent,!!capture,requesting]"));
                SystemClock.sleep(5200);note("endpoint "+js("[window.qaMic,$('status').textContent,!!capture,requesting]"));
                if(current){
                    check("qaMic==='opened'");
                    waitJS("!capture&&!requesting",15);
                    check("$('status').textContent.includes('未检测到足够声音')");
                }
                js("reset();navigator.mediaDevices.getUserMedia=qaGet");
            }
            stage="benchmark local speech";
            note("start "+SystemClock.elapsedRealtime());
            for(int i=0;i<count;i++){
                String id=cases.getJSONObject(i%cases.length()).getString("id");
                if(!id.matches("[0-9-]+"))throw new IOException();
                sample(id,mode.equals("snr15")?"'snr15'":"'direct'",65);
            }
            note("end "+SystemClock.elapsedRealtime());
            if(!mode.equals("bench")&&!mode.equals("snr15")){
                stage="virtual speech stream";
                sample(cases.getJSONObject(0).getString("id"),"'stream'",50);
                check("!!take && !busy && !capture && !!take.heard");
                js("$('keep').checked=true;$('vocab').value='qa check';buttons('rating')[2].click()");
                waitJS("idx===1&&!saving",12);
                js("$('journal').click()");waitJS("log.length>0 && log[0].audio",10);
                note("history "+js("[log.length,log[0].audio,log[0].vocab==='qa check']"));
            }
            if(profile.equals("compact")&&!patched)throw new IOException("Override not used");
            note("profile "+profile+" override="+patched);
            stage="release recognizer";
            if(!mode.equals("idle")&&!mode.equals("mic"))js("releaseLocal()");
            waitJS("!model && !cancelLocal",40);
            note("released "+SystemClock.elapsedRealtime());
            SystemClock.sleep(2500);
            end.putString("stream","PASS\n");finish(Activity.RESULT_OK,end);
        }catch(Throwable e){end.putString("stream","FAIL "+e.toString()+"\n");finish(Activity.RESULT_CANCELED,end);}
    }
}
