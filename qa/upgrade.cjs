'use strict';
// A clean hosted Windows VM, one temporary Edge profile, two verified GitHub Release executables.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {chromium}=require('playwright-core');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const site='http://127.0.0.1:43627/';
const online=()=>fetch(site,{signal:AbortSignal.timeout(1200)}).then(r=>r.ok,()=>false);
async function main(){
 assert(process.env.GITHUB_ACTIONS==='true'&&process.platform==='win32');
 assert(!await online(),'Port in use. Existing service left untouched.');
 const b=await chromium.launch({channel:'msedge',headless:true,chromiumSandbox:true,
   args:['--disable-background-networking','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
 let proc;
 async function boot(exe){
   assert(!await online());
   proc=spawn(path.resolve(exe),['--test'],{stdio:'inherit'});
   for(let i=0;i<100;i++){
     assert(proc.exitCode===null);
     if(await online())return;
     await wait(150)
   }
   throw Error('Echo failed to open')
 }
 async function close(){
   if(proc&&proc.exitCode===null&&proc.signalCode===null){
     const done=once(proc,'exit');proc.kill();await done
   }
   proc=null
 }
 try{
   await boot(process.argv[2]);
   const context=await b.newContext();
   const blocked=[];
   await context.route('**/*',route=>{
     const u=route.request().url();
     if(u.startsWith(site)||u.startsWith('blob:')||u.startsWith('data:'))return route.continue();
     blocked.push(new URL(u).origin);return route.abort()
   });
   const p=await context.newPage();
   p.setDefaultTimeout(18000);
   await p.goto(site);await p.waitForSelector('#shelf button');
   assert.equal(await p.locator('#importTake').count(),1);
   // The previous EXE is identified by its pinned Beta 3 digest. Its header
   // still read Beta 2, but it already shipped with sentence stepping.
   assert.equal(await p.locator('#stepMode').count(),1);
   assert.equal(await p.locator('#stepMode').textContent(),'逐句暂停');
   assert.notEqual(await p.locator('header small').first().textContent(),'2.1 BETA 4');
   await p.click('#start');await p.click('#config');await p.selectOption('#power','off');await p.click('#settings form button');
   await p.evaluate(fs.readFileSync('sample.js','utf8'));
   const fixture=JSON.parse(fs.readFileSync('voices/cases.json'))[0];
   const clip=fs.readFileSync('voices/'+fixture.id+'.flac').toString('base64');
   const out=await p.evaluate(input=>qaSample(input,'stream'),clip);
   assert(out.duration>1&&out.ended&&!out.text);
   await p.check('#keep');await p.click('#notes summary');await p.fill('#vocab','upgrade');
   await p.locator('#rating button').nth(2).click();await p.waitForFunction(()=>idx===1&&!saving);
   await p.click('#journal');await p.waitForSelector('#entries article');
   const snapshot=()=>p.evaluate(async()=>{
     if(log.length!==1||!log[0].audio||log[0].vocab!=='upgrade')throw Error('Missing original practice');
     const pcm=await api('take/'+log[0].id);
     return [log[0].id,log[0].line,log[0].rating,log[0].duration,pcm.byteLength,
       Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',pcm)))]
   });
   const original=await snapshot();
   assert(original[4]>32000);
   await p.goto('about:blank');await close();
   await boot(process.argv[3]);
   const second=spawn(path.resolve(process.argv[3]),['--test'],{stdio:['ignore','pipe','inherit']});
   let message='';
   second.stdout.on('data',b=>{message+=b.toString()});
   const deadline=setTimeout(()=>{if(second.exitCode===null)second.kill()},18000);
   const [exitCode]=await once(second,'close');
   clearTimeout(deadline);
   assert.equal(exitCode,0);
   assert.match(message,/already be running|port 43627 is busy/);
   assert(proc.exitCode===null&&await online());
   console.log('PASS duplicate launch leaves the original service running');
   await p.goto(site);await p.waitForSelector('#shelf button');
   assert.equal(await p.locator('#importTake').count(),1);
   assert.equal(await p.locator('#stepMode').count(),1);
   assert.equal(await p.locator('header small').first().textContent(),'2.1 BETA 4');
   await p.click('#journal');await p.waitForSelector('#entries article');
   assert.deepEqual(await snapshot(),original);
   await p.locator('#entries article button').first().click();
   await p.waitForFunction(()=>activeAudio&&activeAudio.currentTime>0);
   console.log('PASS EXE upgrade in the same Edge profile, note and opt-in audio byte identity and replay');
   await close();
   await p.waitForSelector('#serviceWarning',{timeout:41000});
   await boot(process.argv[3]);
   await p.waitForSelector('#serviceWarning',{state:'hidden',timeout:41000});
   assert.deepEqual(await snapshot(),original);
   assert.deepEqual(blocked,[]);
   console.log('PASS service interruption, reconnection and retained data')
 }finally{
   await close();await b.close()
 }
}
main().catch(e=>{console.error(e);process.exitCode=1});
