'use strict';
// Regression tests for 2.1.0-beta.6, with the same browser profile as the main acceptance pass.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

async function verifyControls(p){
 // Geometry and real hit testing under OS-independent CSS viewport sizes.
 const viewport=p.viewportSize();
 const sizes=[[320,568],[360,800],[375,667],[393,852],[412,915],[430,932],[540,720],
   [740,360],[768,1024],[844,390],[912,1368],[1024,640],[1280,720],[1536,864]];
 for(const [width,height] of sizes){
  await p.setViewportSize({width,height});
  const issues=await p.evaluate(()=>{
   const failures=[];
   if(document.documentElement.scrollWidth>innerWidth+1)failures.push('horizontal overflow');
   const narrow=matchMedia('(max-width:780px),(pointer:coarse)').matches;
   for(const id of ['today','journal','config','speed','listen','record','importTake']){
    const e=document.getElementById(id);
    e.scrollIntoView({block:'center',behavior:'instant'});
    const r=e.getBoundingClientRect();
    const target=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    if(!target||!(target===e||e.contains(target))||r.left<-.5||r.right>innerWidth+.5||
       r.top<-.5||r.bottom>innerHeight+.5||r.width<24||r.height<(narrow?43.9:24))failures.push(id);
   }
   const a=$('listen').getBoundingClientRect(),b=$('record').getBoundingClientRect();
   if(narrow&&(Math.abs(a.top-b.top)>1||a.right>b.left))failures.push('overlap');
   return failures
  });
  assert.deepEqual(issues,[],width+'x'+height+' controls '+issues);
  if(width===320||width===740||width===1280){
   await p.click('#config');await p.waitForSelector('#settings[open]');
   const safe=await p.evaluate(()=>{
     const el=$('settings'),r=el.getBoundingClientRect();
     return r.left>=-.5 && r.top>=-.5 && r.right<=innerWidth+.5 && r.bottom<=innerHeight+.5 &&
       el.scrollWidth<=el.clientWidth+1
   });
   assert(safe,'Settings outside '+width+'x'+height);
   await p.click('#settings form button')
  }
 }
 await p.setViewportSize(viewport);
 await p.evaluate(()=>scrollTo(0,0));
 console.log('PASS practice controls hit tests at 14 viewport sizes and settings dialog at three sizes')
}

async function verifyEntry(p){
 await verifyControls(p);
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
 if(process.env.GITHUB_ACTIONS==='true'||process.env.ECHO_TEST_UNCONFIGURED==='1'){
  await p.click('#precise');
  await p.waitForFunction(()=>!recheck&&!$('checkBasic').hidden);
  assert(await p.evaluate(()=>!model&&!busy&&!!take&&!take.heard&&$('checkStatus').textContent.includes('未配置')));
  console.log('PASS no automatic inference or download when no desktop reviewer is configured')
 }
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
