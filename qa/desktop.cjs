'use strict';
// Test the actual EXE or Mac executable with an ephemeral browser profile and a virtual mic.
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {chromium}=require('playwright-core');
const checks=require('./extras.cjs');
const base='http://127.0.0.1:43627/', win=process.platform==='win32';
const fixtures=JSON.parse(fs.readFileSync('voices/cases.json'));
const count=Number(process.env.ECHO_CASES||48);
const clip=k=>fs.readFileSync('voices/'+fixtures[k].id+'.flac');
const sample=fs.readFileSync(path.join(__dirname,'sample.js'),'utf8');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const read=async(p=base)=>fetch(p,{signal:AbortSignal.timeout(1500)});
const json=(type,value)=>console.log(type,JSON.stringify(value));
const outfile=path.resolve('qa-output.log');
const wav=path.resolve('virtual-input.wav');
const launch=(withMic)=>chromium.launch({
 channel:process.env.ECHO_BROWSER||(win?'msedge':'chrome'),headless:true,chromiumSandbox:true,
 args:['--disable-background-networking','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',
  ...(withMic?['--use-file-for-fake-audio-capture='+wav]:[])]
});
async function prepare(){
 const b=await launch(false);
 try{
  const p=await b.newPage();
  const body=await p.evaluate(async data=>{
   const ab=Uint8Array.from(atob(data),c=>c.charCodeAt(0)).buffer;
   const buf=await new OfflineAudioContext(1,16000,16000).decodeAudioData(ab);
   const pad=8000,pcm=new Int16Array(buf.length+pad+48000);
   pcm.set(Int16Array.from(buf.getChannelData(0),v=>Math.round(32767*v)),pad);
   const s=new Uint8Array(pcm.buffer);
   let out='';for(let i=0;i<s.length;i+=8192)out+=String.fromCharCode(...s.subarray(i,i+8192));
   return btoa(out);
  },clip(0).toString('base64'));
  const audio=Buffer.from(body,'base64'), header=Buffer.alloc(44);
  header.write('RIFF');header.writeUInt32LE(audio.length+36,4);header.write('WAVEfmt ',8);
  header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(1,22);
  header.writeUInt32LE(16000,24);header.writeUInt32LE(32000,28);
  header.writeUInt16LE(2,32);header.writeUInt16LE(16,34);
  header.write('data',36);header.writeUInt32LE(audio.length,40);
  fs.writeFileSync(wav,Buffer.concat([header,audio]));
 }finally{await b.close()}
}
function memory(cdp,server){
 let pending=false,peak=0,ticks=0,serverPeak=0;
 async function take(){
  if(!win)return;
  while(pending)await wait(40);
  pending=true;
  try{
   const {processInfo}=await cdp.send('SystemInfo.getProcessInfo');
   const ids=processInfo.map(v=>Number(v.id)).filter(x=>Number.isSafeInteger(x)&&x>0);
   const code='$p=Get-Process -Id '+ids.join(',')+' -ErrorAction SilentlyContinue; ($p|Measure-Object WorkingSet64 -Sum).Sum; (Get-Process -Id '+server.pid+').WorkingSet64';
   const v=await new Promise((ok,fail)=>require('node:child_process').execFile('pwsh',['-NoProfile','-NonInteractive','-Command',code],
     {timeout:8000},(e,s)=>e?fail(e):ok(s.trim().split(/\s+/).map(Number))));
   if(v.length===2&&v.every(x=>x>0)){
    const total=Math.round((v[0]+v[1])/1048576);
    serverPeak=Math.max(serverPeak,Math.round(v[1]/1048576));peak=Math.max(peak,total);ticks++;
    return total
   }
  }catch(e){console.log('Sample skipped',e.message.slice(0,100))}
  finally{pending=false}
 }
 return {take,result:()=>({sampleCount:ticks,peakWorkingSetSumMiB:peak,peakServerMiB:serverPeak})}
}
async function main(){
 const exe=path.resolve(process.argv[2]);
 assert(fs.statSync(exe).isFile());
 const occupied=await read().then(()=>true,()=>false);
 assert(!occupied,'Echo port already in use; leaving that process alone');
 assert(count>0&&count<=fixtures.length);
 await prepare();
 fs.writeFileSync(outfile,'');
 let b,timer,p;
 const start=Date.now();
 const server=spawn(exe,win?[]:['--test'],{stdio:'inherit',windowsHide:false});
 try{
  for(let i=0;i<160;i++){
   if(server.exitCode!==null)throw Error('Echo quit at startup');
   if(await read().then(r=>r.ok,()=>false))break;
   await wait(100)
  }
  const response=await read();
  assert.equal(response.status,200);assert.match(await response.text(),/Echo/);
  json('BOOT',{os:os.version(),arch:os.machine(),exe:path.basename(exe),ms:Date.now()-start});
  b=await launch(true);
  console.log('BROWSER',process.env.ECHO_BROWSER||(win?'msedge':'chrome'),b.version());
  const cdp=await b.newBrowserCDPSession();
  const mem=memory(cdp,server);
  const errors=[],external=[];
  const context=await b.newContext({viewport:{width:1280,height:820},acceptDownloads:true});
  await context.route('**/*',async route=>{
   const u=route.request().url();
   if(u.startsWith(base)||u.startsWith('blob:')||u.startsWith('data:'))return route.continue();
   external.push(new URL(u).origin);await route.abort();
  });
  p=await context.newPage();
  p.setDefaultTimeout(15000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('crash',()=>errors.push('page crashed'));
  await p.goto(base);await p.waitForSelector('#shelf button');
  assert(await p.evaluate(()=>navigator.mediaDevices&&!!window.AudioWorkletNode&&window.isSecureContext));
  await p.locator('#start').click();await p.waitForSelector('#room');
  const current=(await p.locator('#importTake').count())>0;
  if(process.env.ECHO_TARGET&&process.env.ECHO_TARGET!=='v2.1.0-beta.1')assert(current,'outdated installer');
  if(current)await checks.verifyEntry(p);
  await p.evaluate(sample);
  const before=await mem.take();
  timer=setInterval(()=>mem.take(),3500);
  const cpu=async()=>Object.fromEntries((await cdp.send('SystemInfo.getProcessInfo')).processInfo.map(r=>[r.id,r.cpuTime]));
  const c0=await cpu(), t0=Date.now();
  for(let i=0;i<count;i++){
   const result=await p.evaluate(input=>window.qaSample(input,'direct'),clip(i).toString('base64'));
   fs.appendFileSync(outfile,'QA row '+fixtures[i].id+' '+JSON.stringify(result)+'\n');
   if(i===0||(i+1)%8===0)console.log('Recognized',i+1,'/',count,result.ms,'ms');
  }
  const c1=await cpu(), elapsedMs=Date.now()-t0;
  const cpuSec=Object.keys(c1).reduce((sum,pid)=>sum+c1[pid]-(c0[pid]||0),0);
  json('CPU',{wallSec:elapsedMs/1000,cdpCpuSec:+cpuSec.toFixed(2),avgCores:+(cpuSec*1000/elapsedMs).toFixed(2)});
  await p.evaluate(()=>{const end=stopRecording;stopRecording=()=>{if(capture)window.envelope=[capture.samples,capture.voice,capture.begin,capture.end,capture.stream.getAudioTracks()[0]?.label,Math.max(...capture.chunks.map(a=>Math.max(...a)))];end()};});
  await p.click('#record');
  await p.waitForFunction(()=>!busy&&!requesting&&!capture,null,{timeout:50000});
  let recorded=await p.evaluate(()=>({audio:window.envelope,recognized:!!take?.heard,duration:take?.duration,status:$('status').textContent}));
  json('VIRTUAL_DEVICE',recorded);
  if(!recorded.recognized&&recorded.audio?.[5]===0){
   // Some sandboxed audio services supply zero samples for test files. Keep the sandbox intact.
   const routed=await p.evaluate(input=>window.qaSample(input,'stream'),clip(0).toString('base64'));
   recorded={recognized:!!routed.text,duration:routed.duration,ended:routed.ended};
   json('VIRTUAL_WEB_AUDIO',recorded);assert(routed.ended);
  }
  assert(recorded.recognized&&recorded.duration>=1&&recorded.duration<6);
  await p.click('#mine');await p.waitForFunction(()=>activeAudio&&activeAudio.currentTime>0);
  await p.check('#keep');await p.click('#notes summary');await p.fill('#vocab','practice');
  await p.locator('#rating button').nth(2).click();await p.waitForFunction(()=>idx===1&&!saving);
  await p.click('#journal');await p.waitForSelector('#entries article');
  assert(await p.evaluate(()=>log.length===1&&log[0].audio&&log[0].vocab==='practice'));
  const dl=p.waitForEvent('download');await p.click('#export');
  const exp=JSON.parse(fs.readFileSync(await (await dl).path(),'utf8'));
  assert.equal(exp.length,1);assert(!('pcm' in exp[0]));
  await p.reload();await p.waitForSelector('#shelf button');await p.click('#journal');
  await p.waitForSelector('#entries article');await p.locator('#entries article button').first().click();
  await p.waitForFunction(()=>activeAudio&&activeAudio.currentTime>0);
  console.log('PASS auto-stop, saved replay, notes, text export and reload');
  await p.click('#today');await p.click('#importBtn');
  const subs='1\n00:00:00,300 --> 00:00:01,500\nAlex: First short line.\n\n2\n00:00:01,700 --> 00:00:03,100\nRobin: Another short line.\n';
  await p.setInputFiles('#subs',{name:'test.srt',mimeType:'text/plain',buffer:Buffer.from(subs)});
  await p.setInputFiles('#file',wav);await p.click('#add');
  await p.waitForSelector('#importer',{state:'hidden'});await p.click('#start');
  await p.waitForSelector('#room');await p.click('#all');
  assert.equal(await p.textContent('#en'),'First short line.');await p.click('#listen');
  await p.waitForFunction(()=>video.paused&&video.currentTime>=1.47);
  const at=await p.evaluate(()=>video.currentTime);
  assert(at<1.82,'segment overrun '+at);await p.selectOption('#actor',{label:'Robin'});
  await p.selectOption('#mode',{index:2});await p.click('#listen');
  await p.waitForFunction(()=>video.paused&&!video.seeking&&$('status').textContent==='轮到你了 · 未录音');
  const stop=await p.evaluate(()=>video.currentTime);
  assert(Math.abs(stop-1.7)<.045,'role overrun '+stop);json('PASS segment and role cue',{at,stop});
  for(const [width,height] of [[320,640],[360,760],[390,844],[412,915],[844,390],[768,1024],[1024,768],[1366,768]]){
   await p.setViewportSize({width,height});
   const overflow=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   assert(overflow<2,'horizontal overflow at '+width+' by '+overflow)
  }
  await p.click('#config');await p.selectOption('#power','off');await p.click('#settings form button');
  await p.evaluate(sample);
  const stream=await p.evaluate(input=>window.qaSample(input,'stream'),clip(0).toString('base64'));
  assert(stream.ended&&stream.duration>1&&!stream.text);
  assert(await p.evaluate(()=>!model&&!cancelLocal&&!!take));
  console.log('PASS adaptive layouts and low-power capture with no active recognizer');
  await p.click('#discard');
  if(current)await checks.verifyFile(p,wav,mem);
  clearInterval(timer);const final=await mem.take();
  json('MEM',{before,final,...mem.result()});if(win)assert(mem.result().sampleCount>=2);
  if(current && process.env.ECHO_MOVIE==='1'){
    await p.evaluate(fs.readFileSync(path.join(__dirname,'movie.js'),'utf8'));
    const input=fs.readFileSync('echo-dialogue.mp4').toString('base64');
    json('PASS MP4 and VTT',await p.evaluate(v=>window.qaMovie(v),input));
  }
  if(current && process.env.ECHO_SNR15==='1'){
    assert.equal(count,48);
    await p.evaluate(sample);
    fs.writeFileSync('snr15.log','');
    for(let i=0;i<count;i++){
      const result=await p.evaluate(input=>window.qaSample(input,'snr15'),clip(i).toString('base64'));
      fs.appendFileSync('snr15.log','QA row '+fixtures[i].id+' '+JSON.stringify(result)+'\n');
    }
    console.log('PASS separate 15 dB speech diagnostics',count);
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('PASS no page errors or external application requests');
 }catch(e){
  if(p)console.log('Status:',await p.locator('#status').textContent({timeout:2000}).catch(()=>'?'));
  throw e
 }finally{
  clearInterval(timer);
  if(b)await b.close().catch(()=>{});
  if(server.exitCode===null)server.kill()
 }
}
main().catch(e=>{console.error(e);process.exitCode=1});
