// Injected only in a clean browser or temporary test APK. No timing or event handlers are replaced.
window.qaMovie=async function (b64) {
 const get=id=>document.getElementById(id);
 const pause=ms=>new Promise(r=>setTimeout(r,ms));
 const video=get('movie');
 function ensure(ok,label){
  if(!ok)throw Error(label+' / '+JSON.stringify([get('status').textContent,get('importError').textContent,video.currentTime,video.error?.code]));
 }
 async function wait(ok,label,ms=12000){
  const due=performance.now()+ms;
  while(!ok()&&performance.now()<due)await pause(50);
  ensure(ok(),label)
 }
 function select(id,val){
  const s=get(id);
  s.value=val;ensure(s.value===val,'missing option '+id);
  s.dispatchEvent(new Event('change',{bubbles:true}))
 }
 function file(id,f){
  const dt=new DataTransfer();
  dt.items.add(f);get(id).files=dt.files;
  get(id).dispatchEvent(new Event('change',{bubbles:true}))
 }
 get('today').click();
 await wait(()=>!get('home').hidden,'home');
 get('importBtn').click();
 const vtt='WEBVTT\n\n00:00:00.200 --> 00:00:02.020\n<v Alex>Is this seat taken?</v>\n\n00:00:02.500 --> 00:00:05.320\n<v Robin>Go ahead. I was just leaving.</v>\n';
 file('subs',new File([vtt],'echo-dialogue.vtt',{type:'text/vtt'}));
 file('file',new File([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],'echo-dialogue.mp4',{type:'video/mp4'}));
 get('add').click();
 await wait(()=>!get('importer').open&&get('chosen').textContent==='echo-dialogue.vtt','import');
 get('start').click();
 await wait(()=>!get('room').hidden,'start');
 get('all').click();
 ensure(get('en').textContent==='Is this seat taken?','VTT voice cue');
 async function play(label,from,target,control='listen'){
  let advanced=false;
  const progress=()=>{if(!video.paused&&video.currentTime>=from+.2&&video.currentTime<=target-.16)advanced=true};
  video.addEventListener('timeupdate',progress);
  get(control).click();
  await wait(()=>advanced&&video.paused&&get('status').textContent===label,'playback '+label,16000);
  video.removeEventListener('timeupdate',progress);
  const at=video.currentTime;
  ensure(video.videoWidth===320&&video.videoHeight===180&&video.readyState>=2,'movie decode');
  ensure(at>=target-.045&&at<target+.25,'cue stop '+target);
  await pause(650);
  ensure(video.paused&&Math.abs(video.currentTime-at)<.01,'no automatic advance');
  return +at.toFixed(3)
 }
 select('speed','1');
 const first=await play('播放结束',.2,2.02);
 select('actor','Robin');
 get('mode').selectedIndex=2;
 get('mode').dispatchEvent(new Event('change',{bubbles:true}));
 ensure(get('peek').textContent==='揭晓原句','role needs a hint');
 let leaked=false;
 const hear=()=>{if(!video.paused&&!video.seeking&&video.currentTime>=2.5)leaked=true};
 const watch=setInterval(hear,15);
 let prompt;
 try{prompt=await play('轮到你了 · 未录音',.2,2.5)}finally{clearInterval(watch)}
 ensure(!leaked&&Math.abs(prompt-2.5)<.045&&!capture&&!requesting,'next voice started');
 get('peek').click();
 ensure(get('en').textContent==='Go ahead. I was just leaving.','target line');
 select('speed','.8');
 const response=await play('播放结束',2.5,5.32,'original');
 ensure(video.playbackRate===.8,'rate');
 const rate=video.playbackRate;
 select('mode','听后跟读');select('actor','');select('mode','逐句暂停');select('speed','1.2');
 ensure(get('all').hidden&&get('next').textContent==='下一句','sequential controls');
 const stepStart=await play('本句结束',.2,2.02);
 ensure(get('en').textContent==='Is this seat taken?','step should wait');
 ensure(get('listen').textContent==='继续','continue action');get('listen').click();
 await wait(()=>video.currentTime>4.9&&video.paused&&get('status').textContent==='本段结束'&&get('listen').textContent==='重播','advance by click');
 const stepEnd=video.currentTime;
 await pause(450);
 ensure(stepEnd>5.27&&stepEnd<5.57&&video.paused&&Math.abs(video.currentTime-stepEnd)<.01,'step did not stay paused');
 ensure(!capture&&!requesting&&!busy&&get('en').textContent==='Go ahead. I was just leaving.','one click, no mic');
 get('today').click();await wait(()=>!get('home').hidden,'return home');
 get('importBtn').click();
 const gap='WEBVTT\n\n00:00.100 --> 00:00.480\n<v A>One.</v>\n\n00:05.650 --> 00:05.980\n<v 角色乙>Two.</v>\n';
 file('subs',new File([gap],'echo-gap.vtt',{type:'text/vtt'}));
 file('file',new File([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],'gap.mp4',{type:'video/mp4'}));
 get('add').click();
 await wait(()=>!get('importer').open&&get('chosen').textContent==='echo-gap.vtt','gap import');
 get('start').click();await wait(()=>!get('room').hidden,'gap start');
 select('actor','角色乙');select('mode','我来演');select('speed','1');
 let lead=false,leak=false;
 const observe=()=>{if(!video.paused&&!video.seeking){
  if(video.currentTime>=.1&&video.currentTime<.5)lead=true;
  if(video.currentTime>=5.65)leak=true
 }};
 video.addEventListener('playing',observe);
 const interval=setInterval(observe,20);
 try{
  get('listen').click();
  await wait(()=>video.paused&&!video.seeking&&get('status').textContent==='轮到你了 · 未录音','gap prompt',14000);
 }finally{clearInterval(interval);video.removeEventListener('playing',observe)}
 const gapStop=video.currentTime;
 ensure(lead&&!leak&&Math.abs(gapStop-5.65)<.045,'gap position');
 get('peek').click();ensure(get('en').textContent==='Two.','localized role');
 select('actor','A');
 get('listen').click();
 await wait(()=>video.paused&&!video.seeking&&get('status').textContent==='轮到你了 · 未录音','first cue');
 const firstCue=video.currentTime;
 ensure(Math.abs(firstCue-.1)<.045&&!capture&&!requesting&&get('listen').textContent==='练习结束','first cue or unwanted recording');
 get('today').click();await wait(()=>!get('home').hidden,'return from gap');
 get('importBtn').click();
 const pieces='WEBVTT\n\n00:00.200 --> 00:01.050\n<v A>Will you</v>\n\n00:01.050 --> 00:02.020\n<v A>join us?</v>\n\n00:02.500 --> 00:03.600\n<v B>Sure.</v>\n\n00:03.800 --> 00:05.320\n<v B>I will.</v>\n';
 file('subs',new File([pieces],'echo-fragments.vtt',{type:'text/vtt'}));
 file('file',new File([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],'pieces.mp4',{type:'video/mp4'}));
 get('add').click();await wait(()=>!get('importer').open&&get('chosen').textContent==='echo-fragments.vtt','pieces import');
 get('start').click();await wait(()=>!get('room').hidden,'pieces start');
 select('mode','逐句暂停');select('speed','1');
 ensure(get('en').textContent==='Will you join us?','missing continuation');
 await play('本句结束',.2,2.02);
 get('listen').click();await wait(()=>video.paused&&get('status').textContent==='本句结束'&&get('en').textContent==='Sure.','skip duplicate fragment');
 select('actor','B');select('mode','我来演');get('next').click();
 let other=false,self=false;
 const watchLead=setInterval(()=>{if(!video.seeking&&!video.paused){
  if(video.currentTime>1.10&&video.currentTime<2.02)other=true;
  if(video.currentTime>=2.5)self=true
 }},25);
 try{
  get('listen').click();
  await wait(()=>video.paused&&!video.seeking&&get('status').textContent==='轮到你了 · 未录音','alternate actor lead');
 }finally{clearInterval(watchLead)}
 ensure(other&&!self&&Math.abs(video.currentTime-3.8)<.045&&!capture&&!requesting,'role context or leak');
 select('mode','听后跟读');select('actor','');select('mode','逐句暂停');
 ensure(current().id==='s0-1','fragment history id');
 get('rating').querySelectorAll('button')[1].click();
 await wait(()=>idx===1&&!saving,'save joined line');
 get('journal').click();
 await wait(()=>!get('history').hidden&&log.length&&log[0].line===chosen+':s0-1','joined journal');
 if(wordbook)get('wordbook').click();
 if(difficultOnly)get('difficult').click();
 const again=Array.from(get('entries').querySelectorAll('article button')).find(b=>b.textContent==='重练此句');
 ensure(again,'missing practice action');again.click();
 await wait(()=>!get('room').hidden&&current().id==='s0-1'&&stepMode()&&get('en').textContent==='Will you join us?','re-open saved fragments');
 return {first,prompt,response,rate,history:true,paused:video.paused,stepStart,stepEnd,gapStop,firstCue,fragments:true,alternate:true}
};
true;
