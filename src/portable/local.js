// Keep at most one decoder per page. A cancelled lock request cannot restart a worker.
let model,ready,expiry,cancelLocal,recognitionEpoch=0;
const peer='BroadcastChannel' in window?new BroadcastChannel('echo-speech-idle'):null;
if(peer)peer.onmessage=()=>{if(model&&!cancelLocal)releaseLocal()};
function releaseLocal(){
 recognitionEpoch++;
 clearTimeout(expiry);
 const cancel=cancelLocal;cancelLocal=null;
 if(model)model.worker.terminate();
 model=ready=null;
 if(cancel)cancel(Error('已停止识别'))
}
window.addEventListener('pagehide',releaseLocal);
document.addEventListener('visibilitychange',()=>{if(document.hidden)releaseLocal()});
async function recognizeTake(pcm,epoch){
 if(epoch!==recognitionEpoch||document.hidden)throw Error('已停止识别');
 if(cancelLocal)throw Error('请等上一句完成');
 if(!(pcm instanceof Int16Array)||pcm.length<4000||pcm.length>240000)
  throw Error('请使用 0.25 至 15 秒的录音');
 clearTimeout(expiry);
 const start=performance.now();
 let owner;
 try{
  const result=await new Promise((resolve,reject)=>{
   owner=cancelLocal=reject;
   if(!model){
    peer?.postMessage('release');
    expiry=setTimeout(()=>reject(Error('模型加载超时，录音仍可回听。请稍后重试或切换省电模式。')),35000);
    const current=model={worker:new Worker('/worker.js',{type:'module'}),sequence:0};
    ready=new Promise((ok,fail)=>{
     const failWorker=()=>{
      if(model!==current)return;
      const device=location.hostname==='appassets.androidplatform.net'?'系统 WebView':'浏览器';
      const problem=Error('本地识别未能启动。仍可回听和自评，请更新'+device+'并检查可用内存。');
      fail(problem);
      if(cancelLocal)cancelLocal(problem);else releaseLocal()
     };
     current.worker.onerror=current.worker.onmessageerror=failWorker;
     current.worker.onmessage=({data})=>{
      if(model!==current)return;
      if(data.type==='ready')ok();
      else if(data.type==='error')failWorker();
      else if(data.type==='result'&&data.id===current.sequence&&current.finish){
       const finish=current.finish;current.finish=null;
       finish({text:data.text,uncertain:data.uncertain})
      }
     }
    })
   }
   ready.then(()=>{
    if(cancelLocal!==reject)return;
    clearTimeout(expiry);
    expiry=setTimeout(()=>reject(Error('本句识别超时，仍可回听。建议分句练习或改为手动识别。')),25000);
    const copy=pcm.slice();
    model.finish=resolve;
    model.worker.postMessage({id:++model.sequence,pcm:copy},[copy.buffer])
   }).catch(reject)
  });
  if(cancelLocal!==owner)throw Error('已停止识别');
  clearTimeout(expiry);cancelLocal=null;
  // During a practice session keep a short warm window. Background or
  // home screen transitions terminate the worker separately.
  expiry=setTimeout(releaseLocal,location.hostname==='appassets.androidplatform.net'?15000:20000);
  return {...result,seconds:((performance.now()-start)/1000).toFixed(2),lite:true}
 }catch(e){
  if(cancelLocal===owner)releaseLocal();
  throw e
 }
}
async function localSpeech(pcm){
 const epoch=recognitionEpoch;
 if(!navigator.locks)return recognizeTake(pcm,epoch);
 return navigator.locks.request('echo-speech',{ifAvailable:true},lock=>{
  if(!lock)throw Error('另一窗口正在识别，请稍后再试');
  return recognizeTake(pcm,epoch)
 })
}
if(location.hostname==='127.0.0.1'){
 let checking=false;
 async function heartbeat(){
  if(checking)return;
  checking=true;
  let timer;
  try{
   const control=new AbortController();
   timer=setTimeout(()=>control.abort(),4000);
   const resp=await fetch('/alive',{cache:'no-store',signal:control.signal});
   if(resp.status!==204)throw Error();
   $('serviceWarning').hidden=true
  }catch{
   $('serviceWarning').hidden=false
  }finally{clearTimeout(timer);checking=false}
 }
 setInterval(heartbeat,30000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)heartbeat()});
 window.addEventListener('pageshow',heartbeat)
}
