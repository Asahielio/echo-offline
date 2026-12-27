'use strict';
// Offline state-machine tests. Synthetic timers, locks and worker events; no device or WASM required.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../src/portable/local.js'),'utf8');
const tick=()=>new Promise(ok=>setImmediate(ok));
function harness(host='appassets.androidplatform.net'){
  const timers=new Map(),events={},models=[],decoders=[];
  let id=0,peer;
  const navigator={};
  const document={hidden:false,addEventListener(k,v){events[k]=v}};
  class Channel {
    constructor(){peer=this}
    postMessage(message){assert.equal(message,'release')}
  }
  class Worker {
    constructor(url,options){
      assert.equal(url,'/worker.js');assert.equal(options.type,'module');
      this.closed=0;models.push(this)
    }
    terminate(){this.closed++}
    postMessage({pcm,id},transfer){
      assert.equal(transfer[0],pcm.buffer);
      assert(pcm instanceof Int16Array&&pcm.length===16000);
      const {bytes}=structuredClone({bytes:pcm},{transfer});
      assert(bytes.length===16000&&pcm.length===0);
      decoders.push({id,finish:result=>this.onmessage({data:{type:'result',id,...result}})})
    }
    ready(){this.onmessage({data:{type:'ready'}})}
  }
  const api=vm.runInNewContext(source+'\n({localSpeech,releaseLocal,state:()=>[!!model,!!cancelLocal]})',{
    performance,URL,Int16Array,Float32Array,window:{BroadcastChannel:Channel,addEventListener(k,v){events[k]=v}},
    BroadcastChannel:Channel,document,navigator,Worker,
    location:{hostname:host,href:'https://appassets.androidplatform.net/index.html'},
    setInterval(fn,ms){assert.equal(ms,30000)},setTimeout(fn,ms){timers.set(++id,{fn,ms});return id},clearTimeout(key){timers.delete(key)}
  });
  function time(ms,trigger=false){
    assert.equal(timers.size,1);
    const [[key,t]]=timers;
    assert.equal(t.ms,ms);if(trigger){timers.delete(key);t.fn()}
  }
  const pcm=()=>new Int16Array(16000);
  function idle(){
    assert.deepEqual(Array.from(api.state()),[false,false]);
    assert.equal(timers.size,0);
    assert(models.every(m=>m.closed===1));
  }
  return {api,events,peer,navigator,document,models,decoders,pcm,idle,time,start:()=>api.localSpeech(pcm())}
}
async function main(){
  const t=harness();
  for(const n of [3999,240001])await assert.rejects(t.api.localSpeech(new Int16Array(n)),/15 秒/);
  t.navigator.locks={request:(key,opt,cb)=>cb(null)};
  await assert.rejects(t.start(),/另一窗口/);t.idle();
  let later;
  t.navigator.locks.request=(key,opt,cb)=>new Promise((ok,fail)=>{later=()=>cb({}).then(ok,fail)});
  const blocked=t.start();
  t.api.releaseLocal();later();
  await assert.rejects(blocked,/停止/);assert.equal(t.models.length,0);t.idle();
  delete t.navigator.locks;
  const original=t.pcm(),first=t.api.localSpeech(original);
  await assert.rejects(t.start(),/上一句/);
  t.time(35000);t.models[0].ready();await tick();
  t.time(25000);
  t.peer.onmessage();
  assert.equal(t.models[0].closed,0);
  const r=t.decoders[0];
  const result={text:'one two',uncertain:['one']};
  r.finish(result);r.finish({text:'duplicate'});
  const rec=await first;
  assert.equal(rec.text,'one two');assert.deepEqual(Array.from(rec.uncertain),['one']);
  assert.equal(original.byteLength,32000);
  t.time(15000);
  const again=t.start();await tick();t.time(25000);
  assert.equal(t.models.length,1);
  r.finish({text:'stale'});await tick();t.time(25000);
  t.decoders[1].finish(result);
  await again;t.time(15000,true);t.idle();
  const desktop=harness('127.0.0.1'),pending=desktop.start();
  desktop.models[0].ready();await tick();desktop.decoders[0].finish(result);
  await pending;desktop.time(20000,true);desktop.idle();
  console.log('PASS bounded input, exclusive speech, stale locks, confidence hints, reuse and idle expiry');
  for(const reason of ['load timeout','decode timeout','worker failure','model error','pagehide','hidden','cancel']){
    const h=harness(),pending=h.start(),model=h.models[0];
    // Exercise the Android fallback deterministically, independent of WebView version.
    const startup=reason==='model error'||reason==='worker failure';
    const rejected=assert.rejects(pending,startup
      ? /本地识别未能启动.*仍可回听和自评.*更新系统 WebView/
      : /超时|停止/);
    if(reason==='load timeout')h.time(35000,true);
    else if(reason==='model error')model.onmessage({data:{type:'error'}});
    else if(reason==='worker failure')model.onerror();
    else{
      model.ready();await tick();h.time(25000);
      if(reason==='decode timeout')h.time(25000,true);
      if(reason==='pagehide')h.events.pagehide();
      if(reason==='hidden'){h.document.hidden=true;h.events.visibilitychange()}
      if(reason==='cancel')h.api.releaseLocal();
    }
    await rejected;
    if(h.decoders.length)h.decoders[0].finish(result);
    model.ready();await tick();h.idle();
    if(h.document.hidden)await assert.rejects(h.start(),/停止/);
    assert.equal(h.models.length,1);
  }
  console.log('PASS seven termination paths, no retry from late worker events')
}
main().catch(e=>{console.error(e);process.exitCode=1})
