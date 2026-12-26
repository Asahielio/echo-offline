'use strict';
// Regression tests for 2.1.0-beta.2, with the same browser profile as the main acceptance pass.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

async function verifyEntry(p){
 await p.selectOption('#speed','.8');
 await p.click('#listen');
 await p.waitForFunction(()=>activeAudio?.currentTime>.04);
 assert(await p.evaluate(()=>activeAudio.playbackRate===.8));
 await p.waitForFunction(()=>!activeAudio&&$('status').textContent==='播放结束');
 await p.selectOption('#speed','1');
 const clips=await p.evaluate(async()=>{
   const c=new OfflineAudioContext(1,24000,24000);
   const details=[];
   for(let i=0;i<10;i++){
     const r=await fetch('line'+i+'.wav');
     const b=await c.decodeAudioData(await r.arrayBuffer());
     const peak=b.getChannelData(0).reduce((v,x)=>Math.max(v,Math.abs(x)),0);
     details.push([r.status,+b.duration.toFixed(3),+peak.toFixed(2)])
   }
   return details
 });
 assert(clips.every(([code,duration,peak])=>code===200&&duration>1&&duration<5&&peak>.25&&peak<.99));
 console.log('PASS ten offline examples, decoded speech levels and 0.8x playback');
 const legacySave=await p.evaluate(async()=>{
   // Limit the old-platform simulation to this tab and a single save attempt.
   const rand=Object.getOwnPropertyDescriptor(crypto,'getRandomValues');
   const uuid=Object.getOwnPropertyDescriptor(crypto,'randomUUID');
   try{
     Object.defineProperty(crypto,'randomUUID',{configurable:true,value:undefined});
     Object.defineProperty(crypto,'getRandomValues',{configurable:true,value:()=>{throw Error('unavailable')}});
     await buttons('rating')[2].onclick();
     return !saving&&idx===0&&$('notice').textContent.includes('重试')&&log.length===0
   }finally{
     if(rand)Object.defineProperty(crypto,'getRandomValues',rand);else delete crypto.getRandomValues;
     if(uuid)Object.defineProperty(crypto,'randomUUID',uuid);else delete crypto.randomUUID
   }
 });
 assert(legacySave);
 console.log('PASS unavailable record ID leaves rating controls available for retry');
 const opening=await p.evaluate(async()=>{
  const prev=navigator.mediaDevices.getUserMedia;
  const c=new AudioContext(),dest=c.createMediaStreamDestination();
  let finish;
  try{
   navigator.mediaDevices.getUserMedia=()=>new Promise(ok=>finish=ok);
   $('record').click();const waiting=requesting;
   $('record').click();finish(dest.stream);
   await new Promise(r=>setTimeout(r,100));
   return [waiting,requesting,!!capture,dest.stream.getTracks()[0].readyState]
  }finally{navigator.mediaDevices.getUserMedia=prev;await c.close()}
 });
 assert.deepEqual(opening,[true,false,false,'ended']);
 console.log('PASS cancel delayed microphone acquisition and close late stream');
 const denied=await p.evaluate(async()=>{
  const prev=navigator.mediaDevices.getUserMedia;
  try{
   navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('permission missing','NotAllowedError')};
   await record();
   return !capture&&!requesting&&$('status').textContent.includes('授权')
  }finally{navigator.mediaDevices.getUserMedia=prev}
 });
 assert(denied);console.log('PASS microphone denied without capture');
}
async function verifyFile(p,wav,mem){
 await p.reload();await p.waitForSelector('#shelf button');await p.click('#start');
 assert.equal(await p.inputValue('#power'),'off');
 await p.click('#config');await p.selectOption('#power','manual');await p.click('#settings form button');
 const choose=async file=>{
  const selected=p.waitForEvent('filechooser');
  await p.click('#importTake');await (await selected).setFiles(file)
 };
 await choose({name:'truncated.wav',mimeType:'audio/wav',buffer:fs.readFileSync(wav).subarray(0,40)});
 await p.waitForFunction(()=>$('notice').textContent.includes('PCM WAV'));
 assert(await p.evaluate(()=>!take&&!model));
 await choose(wav);await p.waitForSelector('#result');
 assert(await p.evaluate(()=>take?.pcm.length>20000&&!take.heard&&!model&&!busy));
 await p.click('#review');await p.waitForFunction(()=>busy);
 await p.click('#discard');
 await p.waitForFunction(()=>!busy&&!!take&&!model&&!cancelLocal);
 assert.equal(await p.evaluate(()=>take.heard),'');
 await p.click('#review');await p.waitForFunction(()=>!!take?.heard&&!busy,null,{timeout:65000});
 console.log('PASS power-mode retention, malformed WAV, manual speech, cancel and retry');
 const loaded=await mem.take();
 await p.waitForFunction(()=>!model&&!cancelLocal,null,{timeout:39000});
 await p.waitForTimeout(1500);
 const idle=await mem.take();
 console.log('IDLE',JSON.stringify({loadedMiB:loaded,idleMiB:idle,workerReleased:true}));
 await p.locator('#rating button').nth(2).click();
 await p.waitForFunction(()=>idx===1&&!saving);
 await p.click('#journal');await p.waitForFunction(()=>log.length===2);
 assert(await p.evaluate(()=>log[0].audio===false&&!!log[0].heard&&log[1].audio===true));
 await p.click('#wordbook');assert.equal(await p.locator('#entries article').count(),1);
 console.log('PASS latest recording not saved by default, retained earlier opted-in recording');
}
module.exports={verifyEntry,verifyFile};
