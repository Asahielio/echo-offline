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
    void session()throws Exception{
        stage="endurance";
        check("log.length===0 && !document.hidden");
        js(new String(read("session.js"),"UTF-8"));
        note("start "+SystemClock.elapsedRealtime());
        js("window.qaEnd=null;qaSession().then(x=>qaEnd=x,e=>qaEnd={error:String(e)});true");
        long stop=SystemClock.elapsedRealtime()+8100000L;
        while(SystemClock.elapsedRealtime()<stop){
            SystemClock.sleep(5000);
            String text=js("({watch:window.qaWatch,end:window.qaEnd})");
            if(text==null||text.equals("null")||text.equals("{}"))throw new IOException("WebView state lost");
            JSONObject state=new JSONObject(text);
            JSONObject watch=state.optJSONObject("watch");
            if(watch!=null)note("SESSION_SAMPLE "+SystemClock.elapsedRealtime()+" "+watch.toString());
            JSONObject done=state.optJSONObject("end");
            if(done==null)continue;
            if(!done.optBoolean("ok")||done.optInt("cycles")!=40||done.optInt("saved")!=400||
                done.optInt("retained")!=15||done.optInt("releases")!=40)throw new IOException(done.toString());
            note("end "+SystemClock.elapsedRealtime());
            note("SESSION_PASS "+done.toString());
            return;
        }
        throw new IOException("Session exceeded the allowed duration");
    }
    void reopenSession()throws Exception{
        stage="verify saved audio after a cold start";
        waitJS("log.length===400 && log.filter(r=>r.audio).length===15",25);
        js("$('journal').click()");
        waitJS("!!document.querySelector('#entries article')",12);
        js("Array.from(document.querySelectorAll('#entries article button')).find(e=>e.textContent==='回听').click()");
        waitJS("!!activeAudio && activeAudio.currentTime>0",12);
        check("!model && !capture && !requesting");
        note("SESSION_RELOAD PASS 400 records, 15 clips, replay after restart");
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
            String job=args.getString("mode","");
            if(job.equals("session")||job.equals("reopen")){
                if(job.equals("session"))session();else reopenSession();
                end.putString("stream","PASS\n");finish(Activity.RESULT_OK,end);return;
            }
            if(args.getString("mode","").equals("recovery")){
                checkRecovery(activity);
                if(args.getString("movie","").equals("true"))checkMovie();
                end.putString("stream","PASS\n");finish(Activity.RESULT_OK,end);return;
            }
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
                if("true".equals(js("matchMedia('(max-width:780px),(pointer:coarse)').matches"))){
                    check("getComputedStyle($('record').parentElement).display==='grid' && Math.abs($('record').getBoundingClientRect().top-$('listen').getBoundingClientRect().top)<2");
                }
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
            if(current)check("typeof WebAssembly==='object' && typeof window.Worker==='function' && self.isSecureContext");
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
