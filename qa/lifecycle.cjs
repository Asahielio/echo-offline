'use strict';
// Offline state-machine tests. Synthetic timers, locks and Vosk events; no device or WASM required.
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../src/portable/local.js'),'utf8');
const tick=()=>new Promise(ok=>setImmediate(ok));
function harness(){
  const timers=new Map(),events={},models=[],decoders=[];
  let id=0,peer;
  const navigator={};
  const document={hidden:false,addEventListener(k,v){events[k]=v}};
  class Channel {
    constructor(){peer=this}
    postMessage(message){assert.equal(message,'release')}
  }
  class Model extends EventEmitter {
    constructor(url){
      super();assert.equal(url,'https://appassets.androidplatform.net/model.tar.gz');
      this.closed=0;
      this.worker={terminate:()=>{this.closed++}};
      models.push(this);
      this.KaldiRecognizer=class extends EventEmitter {
        constructor(rate){super();assert.equal(rate,16000);decoders.push(this);this.removed=0}
        remove(){this.removed++}
        setWords(value){assert.equal(value,true)}
        acceptWaveformFloat(samples,rate){assert.equal(rate,16000);assert.equal(samples.length,16000)}
        retrieveFinalResult(){this.finalized=true}
      }
    }
  }
  const api=vm.runInNewContext(source+'\n({localSpeech,releaseLocal,state:()=>[!!model,!!cancelLocal]})',{
    performance,URL,Int16Array,Float32Array,window:{BroadcastChannel:Channel,addEventListener(k,v){events[k]=v}},
    BroadcastChannel:Channel,document,navigator,Vosk:{Model},
    location:{hostname:'appassets.androidplatform.net',href:'https://appassets.androidplatform.net/index.html'},
    setTimeout(fn,ms){timers.set(++id,{fn,ms});return id},clearTimeout(key){timers.delete(key)}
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
  const first=t.start();
  await assert.rejects(t.start(),/上一句/);
  t.time(35000);t.models[0].emit('load',{result:true});await tick();
  t.time(25000);
  t.peer.onmessage();
  assert.equal(t.models[0].closed,0);
  const r=t.decoders[0];
  r.emit('partialresult');assert(r.finalized);
  const result={text:'one two',result:[{word:'one',conf:.2},{word:'one',conf:.3},{word:'two',conf:.99}]};
  r.emit('result',{result});r.emit('result',{result});
  const rec=await first;
  assert.equal(rec.text,'one two');assert.deepEqual(Array.from(rec.uncertain),['one']);assert.equal(r.removed,1);
  t.time(30000);
  const again=t.start();await tick();t.time(25000);
  assert.equal(t.models.length,1);
  t.decoders[1].emit('result',{result});
  await again;t.time(30000,true);t.idle();
  console.log('PASS bounded input, exclusive speech, stale locks, confidence hints, reuse and idle expiry');
  for(const reason of ['load timeout','decode timeout','worker failure','model error','pagehide','hidden','cancel']){
    const h=harness(),pending=h.start(),model=h.models[0];
    const rejected=assert.rejects(pending,/超时|停止|不可用/);
    if(reason==='load timeout')h.time(35000,true);
    else if(reason==='model error')model.emit('load',{result:false});
    else if(reason==='worker failure')model.worker.onerror();
    else{
      model.emit('load',{result:true});await tick();h.time(25000);
      if(reason==='decode timeout')h.time(25000,true);
      if(reason==='pagehide')h.events.pagehide();
      if(reason==='hidden'){h.document.hidden=true;h.events.visibilitychange()}
      if(reason==='cancel')h.api.releaseLocal();
    }
    await rejected;
    if(h.decoders.length)h.decoders[0].emit('result',{result});
    model.emit('load',{result:true});await tick();h.idle();
    if(h.document.hidden)await assert.rejects(h.start(),/停止/);
    assert.equal(h.models.length,1);
  }
  console.log('PASS seven termination paths, no retry from late worker events')
}
main().catch(e=>{console.error(e);process.exitCode=1})
