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
    public void onStart(){
        Bundle end=new Bundle();
        try{
            Intent intent=getTargetContext().getPackageManager().getLaunchIntentForPackage("app.echo.offline.practice");
            Activity activity=startActivitySync(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            runOnMainSync(()->web=find(activity.getWindow().getDecorView()));
            if(web==null)throw new IOException("Missing webview");
            waitJS("document.querySelector('#shelf button')!=null",60);
            note("boot "+js("[innerWidth,innerHeight,!!navigator.mediaDevices,typeof AudioWorkletNode,typeof speechSynthesis,typeof WebAssembly,window.isSecureContext]"));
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
            String scenario=args.getString("scenario","fresh");
            note("layout isolated "+scenario);
            SystemClock.sleep(3500);
            check("!!document.getElementById('start')");
            stage="enter lesson";
            js("$('start').click()");waitJS("!$('room').hidden",6);
            if("true".equals(js("!!document.getElementById('importTake')"))){
                stage="play bundled example";
                check("document.documentElement.scrollWidth<=innerWidth+1");
                String speed=scenario.equals("normal")?"1":".8";
                note("demo start speed="+speed);
                js("$('speed').value='"+speed+"';$('listen').click()");
                waitJS("!!activeAudio&&activeAudio.currentTime>0&&activeAudio.playbackRate==="+speed,8);
                waitJS("!activeAudio&&$('status').textContent==='播放结束'",10);
                js("$('speed').value='1'");
                note("demo offline playback "+speed+"x PASS");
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
                sample(id,"'direct'",60);
            }
            note("end "+SystemClock.elapsedRealtime());
            if(!mode.equals("bench")){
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
            if(!mode.equals("idle"))js("releaseLocal()");
            waitJS("!model && !cancelLocal",40);
            note("released "+SystemClock.elapsedRealtime());
            SystemClock.sleep(2500);
            end.putString("stream","PASS\n");finish(Activity.RESULT_OK,end);
        }catch(Throwable e){end.putString("stream","FAIL "+e.toString()+"\n");finish(Activity.RESULT_CANCELED,end);}
    }
}
