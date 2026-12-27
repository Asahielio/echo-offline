'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=f=>fs.readFileSync(path.resolve(__dirname,'../src',f),'utf8');
const w=src('portable/worker.js'),ui=src('ui.js');
assert.match(w,/numThreads=1;/);assert.match(w,/proxy=false;/);
assert.doesNotMatch(w,/https?:|eval\s*\(|new Function|speechSynthesis|document\.|WebSocket/);
let sensitivity=.012;
const {fileVoice,enoughSpeech}=vm.runInNewContext(ui.slice(ui.indexOf('function fileVoice('),ui.indexOf('function resample('))+
 '\n({fileVoice,enoughSpeech})',{$:()=>({value:sensitivity})});
const {variableLevel,useContext,suspectLoop,decode,listenAgain}=vm.runInNewContext(w.slice(w.indexOf('function decode('),w.indexOf('async function transcribe('))+
 '\n({variableLevel,useContext,suspectLoop,decode,listenAgain})',{tokens:['','▁Two','▁word','s','.','▁','<0xC3>','<0xA9>'],TextDecoder});
const floats=fn=>Float32Array.from({length:16000},(_,i)=>fn(i)),pcm=x=>Int16Array.from(x,a=>Math.round(a*32767));
const quiet=floats(i=>Math.sin(i*.09)*(i%4000<2400?.01:.0005));
const solid=floats(i=>.18*Math.sin(i*Math.PI/20));
const silence=floats(()=>0);
let seed=567;
const noise=floats(()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296-.5)*.15);
for(const raw of [solid,silence,noise])assert(!variableLevel(pcm(raw)));
assert(variableLevel(pcm(quiet)));
assert(enoughSpeech(fileVoice(quiet,16000),16000));
assert(!enoughSpeech(fileVoice(silence,16000),16000));
sensitivity=.03;assert(!enoughSpeech(fileVoice(quiet,16000),16000));
assert(!suspectLoop([1,2,1,2,1,2]));assert(suspectLoop([1,2,1,2,1,2,1,2]));
assert.equal(decode([1,2,3,4,5,6,7]),'Two words. é');
assert.deepEqual(Array.from(listenAgain([1,2,3,4],[.8,.23,.9,.1])),['words']);
console.log('PASS quiet files, noise and silence guards, bounded decoding, UTF-8 and listening hints');
// Verify exact input duration, signal gate and the single retry limit independently of the model.
(async()=>{
 const code=w.slice(w.indexOf('async function transcribe('),w.indexOf('async function infer('));
 let elapsed=0,spoken='',calls=[],cost=200;
 const run=vm.runInNewContext(code+'\ntranscribe',{Int16Array,variableLevel,useContext,performance:{now:()=>elapsed},
  infer:async x=>{calls.push(x);elapsed+=cost;return {text:spoken}}});
 const input=pcm(quiet);
 const hiss=pcm(floats(i=>quiet[i]+noise[i]*.045));
 assert(variableLevel(hiss)&&!useContext(hiss));
 await run(hiss);assert.deepEqual(calls,[hiss]);calls=[];
 await run(pcm(silence));assert.equal(calls.length,0);
 await run(input);assert.deepEqual(calls.map(x=>x.length),[19200,16000]);
 assert.deepEqual(calls[0].slice(1600,-1600),input);assert.equal(calls[1],input);
 calls=[];spoken='ok';await run(input);assert.equal(calls.length,1);
 spoken='';calls=[];cost=1501;await run(input);assert.equal(calls.length,1);
 const long=new Int16Array(128001);long.set(input);calls=[];cost=200;
 await run(long);assert.deepEqual(calls.map(x=>x.length),[131201]);
 const full=new Int16Array(240000);full.set(input);calls=[];await run(full);assert.deepEqual(calls,[full]);
 console.log('PASS bounded speech context, sample preservation, silent input and single fallback')
})().catch(e=>{console.error(e);process.exitCode=1});
// A shifted window may replace a doubtful first reading, within a strict
// budget and with neither reference text nor a third attempt.
(async()=>{
 const code=w.slice(w.indexOf('async function transcribe('),w.indexOf('async function infer('));
 async function probe(first,second,t=200){
  const input=pcm(quiet),calls=[];
  const run=vm.runInNewContext(code+'\ntranscribe',{Int16Array,variableLevel,useContext,performance:{now:()=>t*calls.length},
   infer:async x=>{calls.push(x);return calls.length===1?first:second}});
  const res=await run(input);
  assert(calls.length<=2);
  if(calls.length===2){
   assert.equal(calls[1].length,input.length+2560);
   assert.deepEqual(calls[1].slice(640,-1920),input)
  }
  return [res.text,calls.length]
 }
 const a={text:"don't wait",score:-.6},b={text:'do wait',score:-.48};
 assert.deepEqual(await probe(a,b),[b.text,2]);
 assert.deepEqual(await probe(a,b,501),[a.text,1]);
 assert.deepEqual(await probe({...a,score:-.42},b),[a.text,1]);
 for(const v of [{text:'',score:0},{...b,score:-.58},{text:'this is much too long',score:-.15}])
  assert.deepEqual(await probe(a,v),[a.text,2]);
 console.log('PASS limited retry, score margin and word count guard');
})().catch(e=>{console.error(e);process.exitCode=1});
