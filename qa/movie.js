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
 async function play(label,from,target){
  let advanced=false;
  const progress=()=>{if(!video.paused&&video.currentTime>=from+.2&&video.currentTime<=target-.16)advanced=true};
  video.addEventListener('timeupdate',progress);
  get('listen').click();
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
 const prompt=await play('轮到你了',.2,2.42);
 ensure(prompt<2.5,'next voice started');
 get('peek').click();
 ensure(get('en').textContent==='Go ahead. I was just leaving.','target line');
 select('speed','.8');
 const response=await play('播放结束',2.5,5.32);
 ensure(video.playbackRate===.8,'rate');
 return {first,prompt,response,rate:video.playbackRate,paused:video.paused}
};
true;
