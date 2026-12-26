'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=f=>fs.readFileSync(path.resolve(__dirname,'../src',f),'utf8');
const w=src('portable/worker.js'),ui=src('ui.js');
assert.match(w,/numThreads=1;/);assert.match(w,/proxy=false;/);
assert.doesNotMatch(w,/https?:|eval\s*\(|new Function|speechSynthesis|document\.|WebSocket/);
let sensitivity=.012;
const {fileVoice,enoughSpeech}=vm.runInNewContext(ui.slice(ui.indexOf('function fileVoice('),ui.indexOf('function resample('))+
 '\n({fileVoice,enoughSpeech})',{$:()=>({value:sensitivity})});
const {variableLevel,suspectLoop,decode,listenAgain}=vm.runInNewContext(w.slice(w.indexOf('function decode('),w.indexOf('async function transcribe('))+
 '\n({variableLevel,suspectLoop,decode,listenAgain})',{tokens:['','▁Two','▁word','s','.','▁','<0xC3>','<0xA9>'],TextDecoder});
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
