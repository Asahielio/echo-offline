'use strict';
// Deterministic WAV validation and resampling checks. Works offline with Node 22+.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '../src/ui.js'),'utf8');
function section(first,last) {
  const i=src.indexOf(first),j=src.indexOf(last,i);
  assert(i>0&&j>i);
  return src.slice(i,j);
}
const {readWav,resample,measureVoice,enoughSpeech}=vm.runInNewContext(
  section('function readWav(', "$('importTake').onclick")+
  section('function measureVoice(', 'function stopRecording(')+
  '\n({readWav,resample,measureVoice,enoughSpeech})', {$:()=>({value:'0.01'})});
function fixture(hz=16000,ch=1,duration=1,junk=false){
  const start=junk?56:44;
  const length=2*ch*Math.round(hz*duration);
  const b=Buffer.alloc(start+length);
  b.write('RIFF');b.writeUInt32LE(b.length-8,4);
  b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);
  b.writeUInt16LE(ch,22);b.writeUInt32LE(hz,24);b.writeUInt32LE(2*ch*hz,28);
  b.writeUInt16LE(2*ch,32);b.writeUInt16LE(16,34);
  if(junk){b.write('JUNK',36);b.writeUInt32LE(3,40)}
  b.write('data',start-8);b.writeUInt32LE(length,start-4);
  for(let i=start;i<b.length;i+=2*ch)b.writeInt16LE(8192,i);
  return b;
}
let valid=0,invalid=0;
for(const hz of [8000,11025,16000,22050,24000,32000,44100,48000,96000]){
  for(const ch of [1,2]){
    const {raw,rate}=readWav(fixture(hz,ch,1,true).buffer);
    assert.equal(rate,hz);assert.equal(raw.length,hz);
    const pcm=resample(raw,rate,0,raw.length);
    assert.equal(pcm.length,16000);
    assert(pcm.every(x=>x===8192/ch));
    valid++;
  }
}
for(const duration of [.25,15]){
  const {raw,rate}=readWav(fixture(96000,2,duration).buffer);
  assert.equal(resample(raw,rate,0,raw.length).length,duration*16000);
  valid++;
}
function reject(b){
  assert.throws(()=>readWav(b),/PCM WAV/);
  invalid++;
}
for(const b of [new ArrayBuffer(0),new ArrayBuffer(43),fixture(16000,1,.249).buffer,
 fixture(16000,1,15.01).buffer,fixture(7999).buffer,fixture(96001).buffer,fixture(16000,3).buffer])reject(b);
for(const [offset,value] of [[0,1],[4,125],[8,0],[12,0],[16,0],[20,3],[22,0],[28,0],[32,0],[34,24],[36,0],[40,9],[40,0]]){
  const b=fixture();b.writeUInt16LE(value,offset);reject(b.buffer);
}
for(const level of [0,.001,.2,1]){
  const c={samples:0,voice:0,clipped:0,begin:-1,end:0};
  measureVoice(c,new Float32Array(16000).fill(level),16000);
  assert.equal(enoughSpeech(c,16000),level>.01);
  assert.equal(c.clipped,level===1?16000:0)
}
console.log('PASS WAV imports',valid,'valid,',invalid,'invalid, four voice levels, 16 kHz downmix and duration limits');

const {takeAudio}=vm.runInNewContext(section('function takeAudio(', 'function showTake(')+'\n({takeAudio})',{resample});
for(const rate of [8000,16000,44100,48000,96000]){
  const input=Float32Array.from({length:1.5*rate},(_,i)=>Math.cos(i*.013)*.14);
  const c={begin:.51,end:1.07};
  const result=takeAudio(c,rate,input,true);
  const mic=takeAudio(c,rate,input,false);
  assert.equal(result.pcm.length,24000);
  assert.equal(result.pcm.buffer,result.speech.buffer);
  assert.equal(result.speech.length,mic.pcm.length);
  if(rate===16000)assert.deepEqual(result.speech,mic.pcm);
  assert.equal(mic.pcm,mic.speech);
  const longer=takeAudio(c,rate,new Float32Array(input.length+1),true);
  assert.equal(longer.pcm,longer.speech)
}
console.log('PASS exact short WAV timeline and shared lightweight window across five rates');
