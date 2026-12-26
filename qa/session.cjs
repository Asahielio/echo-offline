'use strict';
// Public release, disposable Windows VM, one clean Edge profile, explicit opt-in only.
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),os=require('os');
const {spawn,execFile}=require('child_process'),{promisify}=require('util');
const {chromium}=require('playwright-core');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const base='http://127.0.0.1:43627/';
const available=()=>fetch(base,{signal:AbortSignal.timeout(1200)}).then(r=>r.ok,()=>false);
const output=(name,object)=>console.log(name,JSON.stringify(object));
const deadline=(ms,label)=>new Promise((_,fail)=>{setTimeout(()=>fail(Error(label)),ms).unref()});
async function main(){
 assert.equal(process.env.GITHUB_ACTIONS,'true');
 assert.equal(process.env.ECHO_ENDURANCE,'1');
 assert.equal(process.platform,'win32');
 const exe=path.resolve(process.argv[2]);
 assert(fs.statSync(exe).isFile()&&!await available());
 const proc=spawn(exe,['--test'],{stdio:'inherit'});
 let b;
 try{
   for(let i=0;i<120&&!await available();i++)await wait(125);
   assert(proc.exitCode===null&&await available());
   b=await chromium.launch({channel:'msedge',chromiumSandbox:true,headless:true,args:['--disable-background-networking']});
   output('MACHINE',{os:os.version(),arch:os.machine(),edge:b.version(),memoryMiB:Math.round(os.totalmem()/1048576)});
   const ctx=await b.newContext({viewport:{width:1280,height:800},permissions:[]});
   const errors=[];
   await ctx.route('**/*',rt=>{
     const u=rt.request().url();
     if(u.startsWith(base)||u.startsWith('blob:')||u.startsWith('data:'))return rt.continue();
     errors.push('external application request');return rt.abort();
   });
   const page=await ctx.newPage();
   page.on('pageerror',e=>errors.push(e.message.slice(0,120)));
   page.on('crash',()=>errors.push('page crash'));
   await page.goto(base);await page.locator('#shelf button').first().click();
   const cdp=await b.newBrowserCDPSession();
   const periods=new Map();
   let last=new Map(),cpu=0,peak=0,peakExe=0,samples=0,cycles=0,skips=0;
   const start=Date.now();
   const snap=async state=>{
     const {processInfo}=await cdp.send('SystemInfo.getProcessInfo');
     const ids=[];
     for(const v of processInfo){
       if(!Number.isSafeInteger(v.id)||v.id<1)continue;
       ids.push(v.id);
       if(last.has(v.id))cpu+=Math.max(0,v.cpuTime-last.get(v.id));
       last.set(v.id,v.cpuTime);
     }
     assert(ids.length>0);
     const script='$p=Get-Process -Id '+ids.join(',')+' -ErrorAction SilentlyContinue; ($p|Measure-Object WorkingSet64 -Sum).Sum; (Get-Process -Id '+proc.pid+').WorkingSet64';
     try{
       const {stdout}=await promisify(execFile)('pwsh',['-NoProfile','-NonInteractive','-Command',script],{timeout:8000});
       const [mem,server]=stdout.trim().split(/\s+/).map(Number);
       if(!mem||!server)throw Error('invalid memory sample');
       const total=Math.round((server+mem)/1048576);
       peakExe=Math.max(peakExe,Math.round(server/1048576));peak=Math.max(peak,total);
       samples++;
       if(state){
         if(!periods.has(state.cycle))periods.set(state.cycle,{n:0,peakMiB:0});
         const bucket=periods.get(state.cycle);
         bucket.n++;
         bucket.peakMiB=Math.max(bucket.peakMiB,total);
         if(state.stage==='idle')bucket.idleMiB=total;
       }
     }catch(e){if(++skips>=10)throw e}
   };
   await snap(null);
   await page.evaluate(fs.readFileSync('session.js','utf8'));
   await page.evaluate(()=>{window.qaEnd=null;window.qaSession().then(x=>window.qaEnd=x,e=>window.qaEnd={error:String(e)})});
   for(;;){
     assert.deepEqual(errors,[]);
     assert(proc.exitCode===null&&Date.now()-start<8100000,'app exited or loop timed out');
     const {state,end}=await Promise.race([
       page.evaluate(()=>({state:window.qaWatch,end:window.qaEnd})),deadline(29000,'page unresponsive')
     ]);
     if(end){
       assert(end.ok,JSON.stringify(end));assert.equal(end.cycles,40);
       output('SESSION_PASS',{...end,samples,peak,peakExe,skips,avgCores:+(cpu*1000/(Date.now()-start)).toFixed(3)});
       break
     }
     if(state&&state.cycles>cycles){cycles=state.cycles;output('SESSION_PROGRESS',state)}
     await snap(state);
     await wait(8500);
   }
   assert(samples>=350);
   const idle=[];
   for(let i=1;i<=40;i++){
      const bucket=periods.get(i);assert(bucket);
      output('SESSION_BLOCK',{cycle:i,...bucket});
      if(bucket.idleMiB)idle.push(bucket.idleMiB);
   }
   const median=vals=>vals.sort((a,b)=>a-b)[2];
   assert(idle.length>=32);
   output('SESSION_STATS',{samples,idleCycles:idle.length,peakMiB:peak,firstFiveIdleMedianMiB:median(idle.slice(0,5)),lastFiveIdleMedianMiB:median(idle.slice(-5)),avgCores:+(cpu*1000/(Date.now()-start)).toFixed(3)});
   await page.reload();await page.waitForSelector('#shelf button');
   await page.click('#journal');await page.waitForSelector('#entries article');
   const saved=await page.evaluate(()=>[log.length,log.filter(r=>r.audio).length]);
   assert.deepEqual(saved,[400,15]);
   await page.getByRole('button',{name:'回听',exact:true}).first().click();
   await page.waitForFunction(()=>!!activeAudio && activeAudio.currentTime>0);
   assert.deepEqual(errors,[]);
   console.log('SESSION_RELOAD PASS 400 records, 15 retained clips, replayed audio and no external requests');
   await b.close();b=null;
   const closed=Date.now();
   while(proc.exitCode===null&&Date.now()-closed<214000)await wait(1500);
   assert.equal(proc.exitCode,0);
   assert(!await available());
   output('SESSION_EXIT',{afterClosingSec:Math.round((Date.now()-closed)/1000),portFree:true})
 }finally{
   if(b)await b.close().catch(()=>{});
   if(proc.exitCode===null)proc.kill()
 }
}
main().catch(e=>{console.error(e);process.exitCode=1});
