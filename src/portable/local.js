// One offline recognizer per page. Decode only the current take.
let model,ready,expiry,cancelLocal;
function releaseLocal(){
 clearTimeout(expiry);
 if(model)model.worker.terminate();
 model=ready=null;
 if(cancelLocal)cancelLocal(Error('已停止识别'));
 cancelLocal=null
}
window.addEventListener('pagehide',releaseLocal);
document.addEventListener('visibilitychange',()=>{if(document.hidden)releaseLocal()});
async function localSpeech(pcm){
 if(cancelLocal)throw Error('请等上一句完成');
 clearTimeout(expiry);
 const start=performance.now();
 try{
  const text=await new Promise((resolve,reject)=>{
   cancelLocal=reject;
   expiry=setTimeout(()=>reject(Error('设备处理超时，请切换省电模式')),25000);
   if(!model){
    model=new Vosk.Model(new URL('model.tar.gz',location.href).href,-1);
    ready=new Promise((ok,fail)=>{
     model.on('load',m=>m.result?ok():fail(Error('模型不可用')));
     model.on('error',()=>fail(Error('请检查本地存储空间')));
     model.worker.onerror=()=>fail(Error('当前浏览器不支持离线识别'))
    })
   }
   ready.then(()=>{
    if(cancelLocal!==reject)return;
    const rec=new model.KaldiRecognizer(16000);
    let parts=[];
    rec.on('error',()=>reject(Error('识别失败，请回听')));
    rec.on('result',m=>{parts.push(m.result.text||'');if(!done)finish()});
    let done=false;
    function finish(){done=true;rec.remove();resolve(parts.join(' ').trim())}
    rec.on('partialresult',()=>{if(!done)rec.retrieveFinalResult()});
    rec.acceptWaveformFloat(Float32Array.from(pcm,x=>x/32768),16000)
   }).catch(reject)
  });
  clearTimeout(expiry);cancelLocal=null;expiry=setTimeout(releaseLocal,30000);
  return {text,seconds:((performance.now()-start)/1000).toFixed(2),lite:true}
 }catch(e){releaseLocal();throw e}
}
if(location.hostname==='127.0.0.1')setInterval(()=>fetch('/alive').catch(()=>{}),30000);
if(navigator.locks){
 const decode=localSpeech;
 localSpeech=(pcm)=>navigator.locks.request('echo-speech',{ifAvailable:true},lock=>{
  if(!lock)throw Error('另一窗口正在识别，请稍后再试');
  return decode(pcm)
 })
}
