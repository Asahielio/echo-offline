// A single learner on a disposable profile. Import real shipped sentences, with no microphone.
window.qaSession=async function(){
 const button=id=>document.getElementById(id);
 const must=(state,msg)=>{if(!state)throw Error(msg+' at '+JSON.stringify(window.qaWatch)+' / '+button('status').textContent)};
 const delay=ms=>new Promise(r=>setTimeout(r,ms));
 const until=async(test,label,limit=15000)=>{
   const start=performance.now();
   while(!test()&&performance.now()-start<limit)await delay(120);
   must(test(),label)
 };
 must(!window.qaWatch && !log.length && !document.hidden && button('power').value==='auto','need fresh visible profile');
 must(!button('hands').checked && !capture && !requesting,'unexpected recording');
 const files=[];
 for(let i=0;i<10;i++){
  const r=await fetch('line'+i+'.wav');
  must(r.ok,'example '+i);
  files.push(new File([await r.blob()],'sample'+i+'.wav',{type:'audio/wav'}))
 }
 const started=performance.now();
 const now=()=>Math.round(performance.now()-started);
 const by=async ms=>{if(ms>now())await delay(ms-now())};
 const summary={cycles:0,plays:0,analyses:0,nonempty:0,replays:0,retained:0,saved:0,releases:0,maxMs:0};
 const mark=(cycle,stage)=>{window.qaWatch={cycle,stage,ms:now(),...summary}};
 mark(0,'start');
 for(let cycle=1;cycle<=40;cycle++){
  const slot=now();
  must(!model && !cancelLocal && !busy && !document.hidden,'not idle');
  mark(cycle,'open');
  button('start').click();
  await until(()=>!button('room').hidden,'start');
  button('all').click();
  must(queue.length===10 && all && !button('keep').checked,'demo and defaults');
  for(let i=0;i<10;i++){
   await by(slot+i*13000);
   must(idx===i&&current().id===i&&!dirty&&!take&&!capture&&!requesting&&!document.hidden,'unexpected lesson state');
   mark(cycle,'listen '+i);
   button('listen').click();
   await until(()=>!activeAudio&&button('status').textContent==='播放结束','example did not finish');
   summary.plays++;
   const dt=new DataTransfer();
   dt.items.add(files[i]);button('wav').files=dt.files;
   const at=now();
   mark(cycle,'recognize '+i);
   button('wav').dispatchEvent(new Event('change',{bubbles:true}));
   await until(()=>!!take && !busy,'analysis timed out',66000);
   must(take.eligible&&model&&!cancelLocal&&take.duration>.15 && !button('keep').checked,'model or capture unavailable');
   if(i===2)must(/leave|notebook/i.test(take.heard),'reference check');
   summary.maxMs=Math.max(summary.maxMs,now()-at);
   summary.analyses++;
   if(take.heard)summary.nonempty++;
   mark(cycle,'replay '+i);
   button('mine').click();
   await until(()=>!!activeAudio&&activeAudio.currentTime>.05,'no replay');
   summary.replays++;
   if(i%2===0)button('keep').click();
   button('rating').querySelectorAll('button')[2].click();
   await until(()=>!saving && (!button('home').hidden || idx===i+1),'save');
   summary.saved++
  }
  await until(()=>!button('home').hidden&&log.length===10*cycle,'history count');
  summary.retained=log.filter(r=>r.audio).length;
  must(summary.retained===Math.min(cycle,3)*5,'unexpected audio retention');
  must(log.filter(r=>r.heard).length===summary.nonempty,'transcript loss');
  must((await api('take/'+log.find(r=>r.audio).id)).byteLength>8000,'missing saved recording');
  must(new Set(log.map(r=>r.id)).size===summary.saved,'duplicate entry');
  mark(cycle,'release');
  await until(()=>!model&&!cancelLocal,'idle model did not release',44000);
  summary.releases++;
  summary.cycles=cycle;
  mark(cycle,'idle');
  await by(Math.max(slot+180100,now()+18500));
 }
 must(now()>=7200000&&summary.releases===40&&summary.nonempty>=360,'incomplete run');
 must(!capture&&!requesting&&!busy&&!model&&!activeAudio,'unfinished work');
 button('journal').click();
 await until(()=>!!document.querySelector('#entries article'),'open saved history');
 return {...summary,ms:now(),ok:true}
};
true;
