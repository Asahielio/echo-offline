'use strict';
const $=id=>document.getElementById(id), buttons=id=>[...$(id).querySelectorAll('button')];
const web=document.querySelector('meta[name=session]').content==='browser';
const api=async(path,body)=>{
 if(web)return deviceAPI(path,body);
 const res=await fetch('/'+path,{method:body===undefined?'GET':'POST',headers:{'X-Echo':document.querySelector('meta[name=session]').content},body,signal:AbortSignal.timeout(22000)});
 if(!res.ok)throw Error((await res.json().catch(()=>null))?.error||'服务暂时不可用，请确认启动窗口仍在运行');
 return path.startsWith('take/')?res.arrayBuffer():res.json()
};
const set=(id,s)=>$(id).textContent=s;
let noticeTimer;
function notify(msg){set('notice',msg);$('notice').hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('notice').hidden=true,5000)}
window.addEventListener('unhandledrejection',e=>notify(e.reason?.message||'操作失败，请重试'));
function node(tag,text){const n=document.createElement(tag);n.textContent=text;return n}
const demo=[
 ['Is this seat taken?','这个座位有人吗？'],['Go ahead. I was just leaving.','请坐，我正要走。'],
 ['Wait, did you leave your notebook here?','等等，这是你落下的笔记本吗？'],['Thanks for catching that.','谢谢你提醒我。'],
 ['Are you heading downtown?','你要去市中心吗？'],['I need to catch the last train.','我得赶末班车。'],
 ['We still have a few minutes.','我们还有几分钟。'],['Would you like to walk together?','要一起走吗？'],
 ["I'd love to. Which way is the station?",'好呀，车站在哪边？'],['Just across the bridge, on the right.','过桥后就在右边。']
].map(([en,zh],i)=>({en,zh,role:i%2?'Robin':'Alex',id:i}));
const library={demo:{title:'日常英语 · 第一次见面',rows:demo}};
let catalog,log=[],latest=new Map(),chosen='demo',minutes=25,course,queue=[],idx=0,all=false,hidden=false;
let phase=-1,elapsed=0,lastTick=0,dirty=false,busy=false,take=null,saving=false,job=0,mediaEpoch=0;
const video=$('movie'), fmt=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
const current=()=>queue[idx], roleMode=()=> $('mode').selectedIndex===2;
const stepMode=()=>$('mode').selectedIndex===4;
const inSequence=()=>roleMode()||stepMode();
const line=r=>chosen+':'+r.id;
function due(e){return e.stamp+[5/1440,1,3,7][e.rating]*86400000<=Date.now()}
async function refresh(){
 log=await api('history');latest=new Map(log.slice().reverse().map(e=>[e.line,e]));
 const today=log.filter(e=>new Date(e.stamp).toDateString()===new Date().toDateString());
 set('count',today.length);set('spoken',Math.round(today.reduce((a,e)=>a+e.duration,0)));
 set('due',[...latest.values()].filter(due).length)
}
function shelf(){
 $('shelf').replaceChildren();
 for(const [key,s] of Object.entries(library)){
  const btn=node('button','');
  const dueCount=[...latest.values()].filter(e=>e.line.startsWith(key+':')&&due(e)).length;
  btn.append(node('small',(key==='demo'?'示例 · 离线双人对话':s.imported?'本次导入':'本地学习包')+'　'+dueCount+' 句待复习'),node('b',s.title));
  btn.classList.toggle('on',key===chosen);btn.setAttribute('aria-pressed',key===chosen);
  btn.onclick=()=>{chosen=key;shelf();$('start').focus()};$('shelf').append(btn)
 }
 set('chosen',library[chosen].title);
 const plan={10:[2,3,3,1,1],25:[5,7,8,3,2],45:[10,12,13,6,4]}[minutes];
 set('outline',['复习','精听','跟读','角色','总结'].map((x,i)=>x+' '+plan[i]+' 分').join(' · '));
 buttons('minutes').forEach(b=>b.classList.toggle('on',Number(b.textContent)===minutes))
}
buttons('minutes').forEach(b=>b.onclick=()=>{minutes=Number(b.textContent);shelf()});
let stopTimer,activeAudio,speechTimer,waiting=false;
// Sample the playing file only. Never route the original sound through the
// meter, permission-prompt for a microphone or retain an audio buffer.
let activeMeter=null;
function closeMeter(){
 const m=activeMeter;activeMeter=null;
 if(!m)return;
 try{m.source?.disconnect()}catch{}
 for(const t of m.stream?.getTracks()||[])try{t.stop()}catch{}
 try{m.ctx?.close().catch(()=>{})}catch{}
}
function openMeter(){
 if(!video.captureStream||typeof AudioContext!=='function')return null;
 try{
  const m=activeMeter={};
  m.stream=video.captureStream();
  for(const t of m.stream.getVideoTracks())t.stop();
  if(!m.stream.getAudioTracks().length){closeMeter();return null}
  m.ctx=new AudioContext();
  m.source=m.ctx.createMediaStreamSource(m.stream);
  const meter=m.ctx.createAnalyser();
  meter.fftSize=1024;
  m.source.connect(meter);
  const frame=new Float32Array(meter.fftSize);
  return ()=>{
   if(m!==activeMeter||m.ctx.state!=='running')return 0;
   meter.getFloatTimeDomainData(frame);
   let v=0;for(let i=0;i<frame.length;i++)v+=frame[i]*frame[i];
   return Math.sqrt(v/frame.length)
  }
 }catch{closeMeter();return null}
}
function quiet(){
 stopWord();
 closeMeter();
 mediaEpoch++;clearTimeout(stopTimer);clearTimeout(speechTimer);video.onerror=video.onloadedmetadata=video.onseeked=null;video.pause();
 if(activeAudio){activeAudio.pause();URL.revokeObjectURL(activeAudio.src);activeAudio=null}
 window.speechSynthesis?.cancel()
}
function askLeave(){return !dirty||confirm('本次跟读还没有保存，确定放弃吗？')}
$('pair').onclick=()=>{if(take&&!busy)play(current(),false,false,()=>replay(take.pcm))};
function reset(){
 resetCheck();
 waiting=false;$('original').hidden=true;
 $('pair').hidden=true;
 job++;quiet();abortCapture();if(busy)api('stop','').catch(()=>{});
 busy=dirty=false;take=null;$('result').hidden=true;$('record').disabled=false;
 set('record','● 跟读');set('status','');$('keep').checked=false;
}
function echoBack(){
 const dialog=document.querySelector('dialog[open]');
 if(dialog){dialog.close();return true}
 if(!$('room').hidden||!$('history').hidden){goHome();return true}
 return false
}
function screen(id){
 if(id!=='room'&&typeof releaseLocal==='function'&&!busy)releaseLocal();
 for(const name of ['home','room','history'])$(name).hidden=id!==name;
 $('journal').classList.toggle('on',id==='history');$('today').classList.toggle('on',id==='home');window.scrollTo(0,0)
}
async function goHome(){
 if(saving||!askLeave())return;
 reset();video.removeAttribute('src');video.load();screen('home');await refresh();shelf()
}
$('back').onclick=$('today').onclick=$('brand').onclick=goHome;
// Join only clear mid-sentence breaks. Raw cue ids and individual history stay intact.
// Keep prior groups intact. A second pass may bridge a connective or a
// lower-case continuation, never split an existing group to create a new one.
function sentenceRows(rows){
 const out=[];
 for(const r of baseGroups(rows)){
  const last=out[out.length-1];
  if(last&&last.role===r.role&&r.a>=last.b&&r.a-last.b<=.480001&&
    (last.parts||1)+(r.parts||1)<=3&&r.b-last.a<=10&&last.en.length+r.en.length<240&&
    !last.flagged&&!r.flagged&&!/^(?:[-–—]|\[|\()/.test(last.en)){
   const link=/(?:,|\b(?:and|because|but|that|if|or|which|when|while|for|from|in|the|to|of|with))$/i.test(last.en);
   const open=/[a-zA-Z0-9,]$/.test(last.en)&&/^[a-z]/.test(r.en);
   const dots=/(?:\.\.\.|…)$/.test(last.en)&&/^(?:\.\.\.|…)\s*(?:[a-z]|I\b)/.test(r.en);
   if((link&&(open||/^I\b/.test(r.en)))||
     (open&&/\s/.test(last.en))||
     (dots&&r.parts)){
    out[out.length-1]={...last,b:r.b,id:(last.parts?last.id:'s'+last.id)+'-'+(r.parts?r.id.slice(1):r.id),
     parts:(last.parts||1)+(r.parts||1),en:dots?last.en.replace(/\s*(?:\.\.\.|…)$/,'')+' '+r.en.replace(/^(?:\.\.\.|…)\s*/,''):last.en+' '+r.en};
    continue
   }
  }
  out.push(r)
 }
 return out
}
function baseGroups(rows){
 const out=[];
 for(const r of rows){
  const last=out[out.length-1];
  // Some subtitles mark a split with dots on both sides of the break.
  const paired=last&&/(?:\.\.\.|…)$/.test(last.en)&&/^(?:\.\.\.|…)\s*(?:[a-z]|I\b)/.test(r.en);
  if(last&&last.role===r.role&&r.a>=last.b&&r.a-last.b<=(paired ? .400001 : .320001)&&
     r.b-last.a<=(paired?10:8)&&(last.parts||1)<3&&last.en.length+r.en.length<240&&
     (paired||(/[a-zA-Z0-9,]$/.test(last.en)&&/^[a-z]/.test(r.en)))&&
     !/^(?:[-–—]|\[|\()/.test(last.en)&&!last.flagged&&!r.flagged){
   out[out.length-1]={...last,id:(last.parts?last.id:'s'+last.id)+'-'+r.id,
    parts:(last.parts||1)+1,b:r.b,
    en:paired?last.en.replace(/\s*(?:\.\.\.|…)$/,'')+' '+r.en.replace(/^(?:\.\.\.|…)\s*/,''):last.en+' '+r.en}
  }else out.push(r)
 }
 return out
}
// Prefer a nearby reply from another labelled speaker. Never use the target
// itself, search over an edit, or assume an unlabelled cue identifies a person.
function leadFor(r,previous){
 const near=previous.get(r);
 if(!near||!r.role||(!near.role&&near.b-near.a>.8)||(near.role&&near.role!==r.role)||r.a-near.b>5||near.b>r.a)return near;
 let fallback,cur=near;
 for(let n=0;n<4;n++){
  const prior=previous.get(cur);
  // An unlabelled lead may be relevant. Only replace it when a known
  // response is close, without crossing another gap or an overlap.
  if(!prior||(!near.role&&prior.role===r.role)||r.a-prior.b>(near.role?12:4)||cur.a-prior.b>(near.role?5:2)||prior.b>cur.a)break;
  cur=prior;
  if(cur.b-cur.a<.35||cur.role===r.role)continue;
  if(cur.role)return cur;
  if(near.role&&!fallback)fallback=cur
 }
 return fallback||near
}
function schedule(){
 const actor=$('actor').value;
 let rows=course.rows.filter(r=>r.en.trim()&&(!actor||r.role===actor));
 if(!all&&!inSequence()){
  function priority(r){
   const e=latest.get(line(r));
   if(e&&due(e))return e.rating;
   if(e)return 10+e.rating;
   if(r.saved)return 4;
   if(!r.flagged&&r.en.split(/\s+/).length>=3&&(!r.b||r.b-r.a>=1.25&&r.b-r.a<=8))return 5;
   return 8
  }
  rows=rows.sort((a,b)=>priority(a)-priority(b)).slice(0,minutes*2)
 }
 // Sequence modes neither truncate the cast nor reorder the conversation for review.
 if(inSequence()&&course.url)rows.sort((a,b)=>a.a-b.a||a.id-b.id);
 if(stepMode()&&course.url&&!actor){
  rows=sentenceRows(rows).map(r=>{
   if(!r.parts)return r;
   const saved=latest.get(line(r));
   return saved?{...r,en:saved.correction||r.en,role:saved.speaker||r.role}:r
  })
 }
 $('all').hidden=inSequence();
 queue=rows;idx=0;set('all',all?'今日练习':'全部台词');$('search').value='';render()
}
function render(){
 const r=current();if(!r)return;
 $('notes').open=false;
 for(const k of ['vocab','meaning','correction','speaker'])$(k).value=latest.get(line(r))?.[k]||'';
 hidden=[1,2].includes($('mode').selectedIndex);reveal();
 set('progress',(inSequence()?'按顺序':all?'全部':'今日')+'　'+(idx+1)+' / '+queue.length);
 set('info',[r.role,r.b?fmt(r.a)+' – '+fmt(r.b):chosen==='demo'&&r.en===demo[r.id]?.en?'内置示范':'本机朗读',r.flagged?'台词待核':'',latest.has(line(r))?'复习':'新句'].filter(Boolean).join(' · '));
 $('prev').disabled=!idx;set('next',idx===queue.length-1?'完成':'下一句');
 set('status',roleMode()?'只练已标注的角色。听完前情停下，揭晓后可听原声。':stepMode()?'每句播完就停，点「继续」听下一句。':$('mode').selectedIndex===3?'建议佩戴耳机，同步练习只回听。':$('power').value==='off'?'省电模式 · 默认只回听和自评。':$('power').value==='manual'?'录好后，点「本地识别」查看转写。':'点跟读开始录音，或直接自评。');
 list()
}
function actionLabel(){
 const last=idx===queue.length-1;
 $('original').hidden=!(roleMode()&&waiting);
 set('listen',waiting&&inSequence()?(last?(roleMode()?'练习结束':'重播'):'继续'):roleMode()&&hidden?'听前情':'▶ 听原声')
}
function reveal(){
 set('en',hidden?(roleMode()?'听完前情，换你接话。':'先听，再说出来。'):current().en);set('zh',hidden?'':current().zh||'');
 actionLabel();
 set('peek',hidden?'揭晓原句':'隐藏原句')
}
function list(){
 const q=$('search').value.toLowerCase().trim();
 const ids=queue.map((r,i)=>i).filter(i=>[queue[i].en,queue[i].zh,queue[i].role].join(' ').toLowerCase().includes(q));
 const offset=Math.max(0,ids.indexOf(idx)-15);
 $('lines').replaceChildren();
 for(const i of ids.slice(offset,offset+100)){
  const r=queue[i],b=node('button','');
  b.classList.toggle('on',i===idx);
  b.append(node('small',(i+1)+'　'+(r.role||'')+(r.b?' · '+fmt(r.a):'')),node('span',hidden&&i===idx?'••••••':r.en));
  b.onclick=()=>move(i);$('lines').append(b)
 }
 if(!ids.length)$('lines').append(node('p','没有匹配的台词'));
 const active=$('lines').querySelector('.on');
 if(active)$('lines').scrollTop=active.offsetTop-$('lines').firstChild.offsetTop-80
}
$('search').oninput=list;
function move(i,listen=false){
 if(saving||!askLeave())return;
 if(i>=queue.length)return goHomeConfirmed();
 reset();idx=Math.max(0,i);render();
 // Only a deliberate next-button press starts playback. It never requests the microphone.
 if(listen)play(current(),roleMode())
}
function goHomeConfirmed(){dirty=false;notify('本轮结束，已自评的练习已保存');return goHome()}
$('prev').onclick=()=>move(idx-1);$('next').onclick=()=>move(idx+1);
$('peek').onclick=()=>{hidden=!hidden;reveal();list()};
$('all').onclick=()=>{if(saving||!askLeave())return;reset();all=!all;schedule()};
let priorActor='',priorMode=0;
$('actor').onchange=$('mode').onchange=e=>{
 const restore=()=>{$('actor').value=priorActor;$('mode').selectedIndex=priorMode};
 if(saving)return restore();
 if(roleMode()&&$('actor').options.length<2){
  restore();notify('请先标注角色。在「生词与台词校对」中标注角色，自评保存后重新进入。');return
 }
 if(!askLeave())return restore();
 const wasOrdered=priorMode===2||priorMode===4;
 reset();
 if(roleMode()&&!$('actor').value){
  if(e.target===$('actor'))$('mode').selectedIndex=0;
  else $('actor').selectedIndex=1
 }
 if(priorActor!==$('actor').value||inSequence()!==wasOrdered||(wasOrdered&&priorMode!==$('mode').selectedIndex))schedule();else render();
 priorActor=$('actor').value;priorMode=$('mode').selectedIndex
};
$('start').onclick=async()=>{
 const key=chosen,item=library[key];$('start').disabled=true;
 try{
  if(!item.rows)item.rows=await api('lesson/'+key);
  if(key!==chosen||$('home').hidden)return;
  if(!item.rows.length)throw Error('没有可练习的台词');
  course={...item,rows:item.rows.map(r=>{
   const saved=latest.get(line(r));
   return {...r,en:saved?.correction||r.en,role:saved?.speaker||r.role,flagged:r.flagged&&!saved?.correction}
  })};all=false;elapsed=0;phase=-1;lastTick=performance.now();
  set('name',course.title);set('phase','准备练习');set('source',item.url?'点击听原声后加载媒体':item.imported?'本机语音 · 导入文本':'Alex 和 Robin · 离线示范');
  $('cover').hidden=false;video.hidden=true;
  const roles=[...new Set(course.rows.map(r=>r.role).filter(n=>n&&!['未标注','原文','未知','多人'].includes(n)))];
  if(item.url){
   const timed=course.rows.slice().sort((a,b)=>a.a-b.a||a.id-b.id);
   course.previous=new Map(timed.map((r,i)=>[r,timed[i-1]]))
  }
  $('actor').replaceChildren(new Option('全部角色',''),...roles.map(n=>new Option(n,n)));
  $('stepMode').disabled=$('stepMode').hidden=!item.url;
  $('actor').hidden=!roles.length;priorActor='';priorMode=$('mode').selectedIndex=0;
  screen('room');schedule();set('timer',fmt(minutes*60))
 }finally{$('start').disabled=false}
};
setInterval(()=>{
 const now=performance.now(),diff=now-lastTick;lastTick=now;
 if($('room').hidden||document.hidden||document.querySelector('dialog[open]'))return;
 const left=minutes*60-elapsed;
 const stage=[...{10:[2,5,8,9,10],25:[5,12,20,23,25],45:[10,22,34,40,45]}[minutes],Infinity].findIndex(end=>elapsed<end*60);
 if(stage!==phase){
  phase=stage;set('phase',['复习 · 回忆到期句','精听 · 尝试盲听','跟读 · 录下你的声音','角色 · 试试我来演','总结 · 重练难句','时间到 · 可继续'][phase]);
 }
 elapsed+=Math.min(diff/1000,1.5);
 const display=fmt(Math.max(0,minutes*60-elapsed));
 if($('timer').textContent!==display)set('timer',display);
 if(left>0&&elapsed>=minutes*60)notify('本次计划时间已到，可以结束或继续练习')
},500);
// Play only the last five seconds of the actual lead-in. Seek to the cue while paused.
function cueWindow(r,previous,before){
 if(!before)return {a:r.a,b:r.b,stop:r.b};
 const stop=r.a;
 if(!previous||!Number.isFinite(previous.a)||previous.a>=stop)return {a:stop,b:stop,stop};
 const b=Math.min(previous.b||stop,Math.max(0,stop-.08));
 if(b<=previous.a)return {a:stop,b:stop,stop};
 return {a:Math.max(previous.a,b-5),b,stop}
}
// The original subtitle end is the earliest stop. Allow a short release
// only for active, varying audio with enough room before the next cue.
function tailLimit(r,next){
 if(!next||r.b-r.a<.55||r.role!==next.role||next.a-r.b<.26)return r.b;
 return Math.min(next.a-.14,r.b+.20)
}
function followTail(s,t,b,limit,level){
 if(t>=limit||!Number.isFinite(level))return false;
 if(t<b){
  if(t>=b-.14&&level>.0001){
   s.low=Math.min(s.low,level);s.high=Math.max(s.high,level);
   s.samples++;s.last=level
  }
  return true
 }
 if(!s.extending){
  if(s.samples<3||s.high<.012||s.high<s.low*1.45||s.last<.006||level<.006)return false;
  s.extending=true;s.threshold=Math.max(.004,Math.min(.014,Math.max(level,s.last)*.30))
 }
 s.soft=level<s.threshold?s.soft+1:0;
 return s.soft<2
}
function playMedia(r,previous,before,token,done){
 const {a,b,stop}=cueWindow(r,previous,before);
 if(!video.src)video.src=course.url;
 video.hidden=false;$('cover').hidden=true;
 const currentPlay=()=>token===mediaEpoch&&!document.hidden;
 function error(){
  if(!currentPlay())return;
  quiet();set('status','无法播放，请检查本地文件、编码和字幕时间。')
 }
 video.onerror=error;
 const rate=Number($('speed').value);
 const limit=!before&&stepMode()&&location.hostname!=='appassets.androidplatform.net'&&!$('actor').value&&$('power').value!=='off'&&r===current()?tailLimit(r,queue[idx+1]):b;
 let level,attempted=false;
 const energy={low:Infinity,high:0,samples:0,last:0,soft:0,extending:false};
 video.playbackRate=rate;
 const seek=()=>{
  if(!currentPlay())return;
  closeMeter();video.pause();
  if(b===stop&&a<b)return done();
  if(stop>video.duration)return error();
  // Some players discard a seek made before metadata is loaded. Wait for the
  // paused seek to finish before prompting (or arming the optional microphone).
  const settled=()=>{
   if(!currentPlay()||video.seeking||Math.abs(video.currentTime-stop)>.08)return;
   video.onseeked=null;clearTimeout(stopTimer);done()
  };
  video.onseeked=settled;
  stopTimer=setTimeout(error,12000);
  video.currentTime=stop;settled()
 };
 if(a>=b){
  if(video.readyState>=1)return seek();
  set('status','正在定位台词…');
  video.onloadedmetadata=()=>{
   video.onloadedmetadata=null;clearTimeout(stopTimer);seek()
  };
  stopTimer=setTimeout(error,12000);
  video.preload='metadata';video.load();return
 }
 if(!capture)set('status',before?'正在播放前情…':'正在播放原声…');
 video.currentTime=a;
 const tick=()=>{
  if(!currentPlay())return;
  if(video.ended){
   if(a>=video.duration||b>video.duration+.25)return error();
   return seek()
  }
  const left=(b-video.currentTime)*1000/rate;
  if(limit>b&&!video.seeking&&video.readyState>=2&&left<=330){
   if(!attempted){attempted=true;level=openMeter()}
   if(level){
    let hold=false;
    try{hold=followTail(energy,video.currentTime,b,limit,level())}catch{level=null;closeMeter()}
    if(hold){
     stopTimer=setTimeout(tick,Math.max(4,Math.min(18,(limit-video.currentTime)*1000/rate)));
     return
    }
   }
  }
  // Wait for the end of a practice sentence. Retain a guard before a role prompt.
  if(!video.seeking&&left<=(before||!stepMode()?9:0))return seek();
  // Sleep between checks. Only the last few milliseconds require a fine timer.
  stopTimer=setTimeout(tick,video.seeking||video.readyState<2?80:Math.min(300,Math.max(4,left-(limit>b&&!attempted?295:8))))
 };
 video.play().then(tick,error)
}
function play(r,before=false,hands=false,after=null){
 quiet();const token=mediaEpoch;
 const done=()=>{
  if(token!==mediaEpoch)return;
  if(after)return after();
  if(before||stepMode()){
   waiting=true;actionLabel();
   set('status',before?'轮到你了 · 未录音':idx===queue.length-1?'本段结束':'本句结束');
   return
  }
  set('status','播放结束');
  if(roleMode())return;
  if(hands&&!dirty&&!busy&&$('hands').checked&&!document.hidden)
   speechTimer=setTimeout(()=>{if(token===mediaEpoch)record()},300)
 };
 const previous=before?(course.previous?leadFor(r,course.previous):course.rows[course.rows.indexOf(r)-1]):null;
 if(course.url&&r.b){
  playMedia(r,previous,before,token,done)
 }else{
  if(before&&!previous)return done();
  const spoken=before?previous:r;
  if(chosen==='demo'&&spoken.en===demo[spoken.id]?.en){
   const name='line'+spoken.id+'.wav';
   set('status','正在播放示例…');
   fetch(name).then(response=>{
    if(!response.ok)throw Error('clip');
    return response.blob()
   }).then(blob=>{
    if(token!==mediaEpoch)return;
    const audio=activeAudio=new Audio(URL.createObjectURL(blob));
    audio.playbackRate=Number($('speed').value);
    audio.onended=()=>{
     if(activeAudio!==audio)return;
     URL.revokeObjectURL(audio.src);activeAudio=null;done()
    };
    return audio.play()
   }).catch(()=>{if(token===mediaEpoch){quiet();set('status','无法播放示例，请重新打开 Echo 或检查输出设备。')}});
   return
  }
  const voice=window.speechSynthesis?.getVoices().find(v=>v.localService&&/^en[-_]/i.test(v.lang));
  if(!voice)return set('status','没有可用的本机英文语音，可直接跟读或导入带字幕的媒体。');
  const u=new SpeechSynthesisUtterance(spoken.en);
  u.voice=voice;u.rate=Number($('speed').value);u.onend=done;
  u.onerror=()=>{if(token===mediaEpoch)set('status','本机朗读不可用')};speechSynthesis.speak(u)
 }
}
window.speechSynthesis?.getVoices();
$('listen').onclick=()=>{
 if(busy||capture||requesting||saving)return;
 if(waiting&&inSequence()){
  if(idx+1<queue.length||roleMode())return move(idx+1,true);
  waiting=false;actionLabel()
 }
 play(current(),roleMode()&&hidden,true)
};
$('original').onclick=()=>{
 if(!busy&&!capture&&!requesting&&!saving&&roleMode()&&waiting)play(current())
};
$('listen').onkeydown=e=>{if(e.repeat&&['Enter',' '].includes(e.key))e.preventDefault()};
$('importBtn').onclick=()=>$('importer').showModal();
function cueText(text){
 // Only decode text entities after removing markup. Subtitles are never HTML.
 const named={amp:'&',lt:'<',gt:'>',nbsp:' ',quot:'"',apos:"'",lrm:'',rlm:''};
 return text.replace(/&(amp|lt|gt|nbsp|quot|apos|lrm|rlm|#39|#x27);/gi,
  (_,key)=>named[key.toLowerCase()]??"'").replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g,'').replace(/\s+/g,' ').trim()
}
function cueVoice(raw){
 const text=raw.slice(0,5000).trim();
 const voices=Array.from(text.matchAll(/<v(?:\.[^\s<>]+)*\s+([^<>]+)>/gi),m=>cueText(m[1]));
 const clean=cueText(text.replace(/<[^<>]*>/g,''));
 if(voices.length){
  // A conversation in one cue must not become one actor's line.
  const role=voices[0].length<=80&&voices.every(v=>v===voices[0])&&/^(?:<[^<>]*>\s*)*<v[.\s]/i.test(text)?voices[0]:'';
  return {en:clean,role}
 }
 const label=clean.match(/^([\p{L}\p{M}][\p{L}\p{M}\p{N} .’'·_-]{0,39})[:：]\s*(.+)$/u);
 if(label&&!(label[2].startsWith('//')||/^(?:https?|ftp|file|mailto)$/i.test(label[1]))){
  return {en:label[2],role:label[1].trim()}
 }
 return {en:clean,role:''}
}
function parse(raw){
 const timed=raw.includes('-->');
 const stamp=t=>t.replace(',','.').split(':').reduce((a,v)=>a*60+Number(v),0);
 const rows=[];
 for(const block of raw.replace(/\r\n?/g,'\n').trim().split(timed?/\n\s*\n/:/\n/)){
  let a,b,text=block;
  if(timed){
   const parts=block.split('\n'),j=parts.findIndex(s=>s.includes('-->'));
   if(j<0)continue;
   const m=parts[j].match(/^\s*([\d:.,]+)\s*-->\s*([\d:.,]+)/);
   if(!m)continue;
   a=stamp(m[1]);b=stamp(m[2]);if(!(b>a&&b<86400))continue;
   text=parts.slice(j+1).join(' ')
  }
  const {en,role}=cueVoice(text);if(!en)continue;
  rows.push({a,b,id:rows.length,en:en.slice(0,1000),role})
 }
 return rows
}
$('add').onclick=async()=>{
 try{
  const f=$('subs').files[0],media=$('file').files[0];
  if(!f||f.size>2000000)throw Error('请选择 2 MB 以内的字幕或文本');
  const raw=await f.text(),rows=parse(raw);
  if(!rows.length||rows.length>8000)throw Error('请检查格式，最多支持 8000 行');
  if(media&&!rows[0].b)throw Error('播放媒体需要带时间码的 SRT 或 VTT');
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode([raw,media?.name,media?.size].join('|')));
  chosen='u'+Array.from(new Uint8Array(hash)).slice(0,16).map(x=>x.toString(16).padStart(2,'0')).join('');
  if(library[chosen]?.url)URL.revokeObjectURL(library[chosen].url);
  library[chosen]={title:f.name,imported:true,rows,url:media?URL.createObjectURL(media):null};
  shelf();$('importer').close()
 }catch(e){set('importError',e.message)}
};
let capture=null,requesting=false,opening=null;
function closeInput(c){
 if(!c)return;
 clearTimeout(c.timeout);
 c.stream?.getTracks().forEach(t=>t.stop());
 if(c.ctx&&c.ctx.state!=='closed')c.ctx.close().catch(()=>{})
}
function abortCapture(){
 requesting=false;
 closeInput(opening);opening=null;
 const c=capture;capture=null;
 if(c){clearTimeout(c.timeout);c.work.port.onmessage=null;c.src.disconnect();c.work.disconnect();closeInput(c)}
 $('meter').hidden=true
}
async function record(){
 if(capture)return stopRecording();
 if(requesting){reset();set('status','已取消，麦克风未启用。');return}
 if(busy||saving||(take&&!askLeave()))return;
 reset();const token=job;
 requesting=true;set('record','取消等待');set('status','等待麦克风权限…');
 const setup=opening={};
 setup.timeout=setTimeout(()=>{
  if(opening===setup){reset();set('status','麦克风响应超时。请确认授权和输入设备，或导入 WAV 录音。')}
 },30000);
 let stream,ctx;
 try{
  if(!navigator.mediaDevices?.getUserMedia||!window.AudioWorkletNode)throw Error('unsupported');
  stream=setup.stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true}});
  if(token!==job||document.hidden){closeInput(setup);if(token===job)reset();return}
  ctx=setup.ctx=new AudioContext();await ctx.resume();await ctx.audioWorklet.addModule('./mic.js');
  if(token!==job||document.hidden){closeInput(setup);if(token===job)reset();return}
  const src=ctx.createMediaStreamSource(stream),work=new AudioWorkletNode(ctx,'capture');
  src.connect(work);work.connect(ctx.destination);
  const shadow=$('mode').selectedIndex===3;
  const c=capture={ctx,src,work,stream,shadow,chunks:[],samples:0,voice:0,begin:-1,end:0,clipped:0};
  clearTimeout(setup.timeout);opening=null;
  requesting=false;dirty=true;set('record','■ 停止');set('status','正在录音 · 再点一次停止');$('meter').hidden=false;
  if(shadow)play(current());
  stream.getAudioTracks()[0].onended=()=>{if(capture===c){reset();set('status','麦克风已断开，请重新录制')}};
  c.timeout=setTimeout(()=>{if(capture===c)stopRecording()},15000);
  work.port.onmessage=({data})=>{
   if(capture!==c)return;
   c.chunks.push(data);
   const rms=measureVoice(c,data,ctx.sampleRate),t=c.samples/ctx.sampleRate;
   $('meter').value=Math.min(1,rms*10);
   if(t>=15||t>=5&&c.begin<0||$('autoStop').checked&&t-c.end>Number($('pauseTime').value)&&(c.voice/ctx.sampleRate>.2||briefReply(c,ctx.sampleRate)))stopRecording()
  }
 }catch(e){
  closeInput(setup);
  if(token===job){
   if(capture?.stream===stream)abortCapture();
   opening=null;requesting=false;set('record','● 跟读');
   const byName={
    NotAllowedError:'未获麦克风授权。请在系统或浏览器中允许录音。',
    NotFoundError:'没有检测到麦克风，请检查输入设备。',
    NotReadableError:'麦克风未能启动。请检查设备是否被占用或已停用。',
    AbortError:'录音设备中断，请重新连接。'
   };
   set('status',(byName[e.name]||(e.message==='unsupported'?'当前环境不支持录音，请更新浏览器或系统 WebView。':'无法启动录音，请检查权限和输入设备。'))+'也可导入 WAV 录音。')
  }
 }
}
$('record').onclick=record;
// Accept bounded, uncompressed WAV only. Never send user files to a decoder service.
function readWav(buf){
 const v=new DataView(buf),u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true);
 const tag=i=>String.fromCharCode(...new Uint8Array(buf,i,4));
 const invalid=()=>{throw Error('请选择 15 秒内的 16 位 PCM WAV 录音，支持单声道或双声道。')};
 if(buf.byteLength<44||tag(0)!=='RIFF'||tag(8)!=='WAVE'||u32(4)+8!==buf.byteLength)invalid();
 let channels,rate,offset,size;
 for(let i=12,n=0;i+8<=buf.byteLength&&n<80;n++){
  const name=tag(i),length=u32(i+4);i+=8;
  if(i+length>buf.byteLength)invalid();
  if(name==='fmt '){
   if(rate||length<16||u16(i)!==1||u16(i+14)!==16)invalid();
   channels=u16(i+2);rate=u32(i+4);
   if(channels<1||channels>2||rate<8000||rate>96000||u16(i+12)!==2*channels||u32(i+8)!==rate*2*channels)invalid()
  }
  if(name==='data'){offset=i;size=length;break}
  i+=length+(length%2)
 }
 if(!rate||!offset||!size||size%(2*channels))invalid();
 const count=size/(2*channels);
 if(count>rate*15||count<rate*.25)invalid();
 const raw=new Float32Array(count);
 for(let i=0,j=offset;i<count;i++,j+=2*channels){
  raw[i]=channels===1?v.getInt16(j,true)/32768:(v.getInt16(j,true)+v.getInt16(j+2,true))/65536
 }
 return {raw,rate}
}
$('importTake').onclick=()=>{
 if(requesting||busy||capture||saving)return notify('请先结束录音或分析');
 quiet();$('wav').value='';$('wav').click()
};
$('wav').onchange=async()=>{
 const file=$('wav').files[0],token=job;
 if(!file||requesting||busy||capture||saving||$('room').hidden)return;
 try{
  if(file.size>6000000)throw Error('文件过大，请选择 15 秒内的 16 位 PCM WAV 录音。');
  const {raw,rate}=readWav(await file.arrayBuffer());
  if(token!==job||requesting||busy||capture||saving||$('room').hidden||document.hidden)return;
  const c=fileVoice(raw,rate);
  if(!enoughSpeech(c,rate))throw Error('未听到清晰人声，请检查文件或调高灵敏度。');
  if(take&&!askLeave())return;
  reset();dirty=true;showTake(c,rate,raw,true)
 }catch(e){notify(e.message)}
 finally{$('wav').value=''}
};
// Quiet local files can have clear syllables below the microphone threshold.
// The fallback never changes live microphone sensitivity or the noisy-room preset.
function fileVoice(raw,rate,fromBriefMic=false){
 const step=Math.max(1,Math.round(rate*.02));
 const fresh=()=>({samples:0,voice:0,clipped:0,begin:-1,end:0,shadow:false});
 const c=fresh(),levels=[];
 const threshold=Number($('sensitivity').value);
 for(let i=0;i<raw.length;i+=step)levels.push(measureVoice(c,raw.subarray(i,i+step),rate,threshold));
 if(enoughSpeech(c,rate)||threshold!==.012||levels.length<12)return c;
 const sorted=levels.slice().sort((a,b)=>a-b);
 const floor=sorted[Math.floor(sorted.length*.1)],speech=sorted[Math.floor(sorted.length*.9)];
 // Brief, changing speech can be shorter than the normal 250 ms span.
 // Keep the whole short take for alignment. Do not loosen the noisy preset.
 // Waiting for auto-stop can put less than 10% speech in the
 // recorder window. Require five independent above-threshold frames.
 const sustained=fromBriefMic&&sorted[sorted.length-5]>Math.max(threshold,1.65*floor);
 if(raw.length<=rate*1.5&&(sustained||speech>=Math.max(.003,1.65*floor))&&
    sorted[Math.floor(sorted.length*.95)]>=Math.max(.004,2*floor)){
  const strong=levels.filter(x=>x>Math.max(.0028,floor*1.65)).length;
  if(strong>=5){
   c.shortSpeech=true;c.begin=0;c.end=raw.length/rate;return c
  }
 }
 if(speech<Math.max(.0045,floor*2.5))return c;
 const gate=Math.max(.0035,Math.min(.009,floor*2));
 const low=fresh();low.samples=c.samples;low.clipped=c.clipped;
 for(let i=0;i<levels.length;i++)if(levels[i]>gate){
  const start=i*step,end=Math.min((i+1)*step,raw.length);
  low.voice+=end-start;if(low.begin<0)low.begin=start/rate;low.end=end/rate
 }
 return low
}
function measureVoice(c,data,rate,threshold=Number($('sensitivity').value)){
 let energy=0;
 for(const x of data){energy+=x*x;if(Math.abs(x)>.99)c.clipped++}
 const rms=Math.sqrt(energy/data.length);
 if(rms>threshold){
  c.voice+=data.length;
  if(c.begin<0)c.begin=c.samples/rate;
  c.end=(c.samples+data.length)/rate
 }
 c.samples+=data.length;
 return rms
}
// Pausing to let the recorder stop is not part of a short answer.
// Keep the sensitivity setting, require multiple microphone blocks,
// and still check the real waveform before accepting the take.
function briefReply(c,rate){
 return !c.shadow&&c.begin>=0&&c.end-c.begin<=1.5&&
  c.voice>=Math.max(2048,rate*.1)&&Number($('sensitivity').value)===.012
}
function captureWindow(c,rate){
 if(enoughSpeech(c,rate)||c.samples<=rate*1.5)return [0,c.samples];
 if(!briefReply(c,rate))return null;
 const size=Math.floor(rate*1.5);
 const start=Math.min(c.samples-size,Math.max(0,Math.round((c.begin+c.end)*rate/2-size/2)));
 return [start,start+size]
}
function enoughSpeech(c,rate){return c.voice/rate>=.15&&c.end-c.begin>=.25||!!c.shortSpeech&&c.end-c.begin>=.25}
function resample(raw,rate,a,end){
 const pcm=new Int16Array(Math.min(240000,Math.floor((end-a)*16000/rate)));
 // Integrate each target interval, including fractional boundaries at 44.1 kHz.
 const step=rate/16000;
 for(let i=0;i<pcm.length;i++){
  const lo=a+i*step,hi=Math.min(end,a+(i+1)*step);
  let value=0;
  for(let j=Math.floor(lo);j<hi;j++)value+=raw[j]*(Math.min(hi,j+1)-Math.max(lo,j));
  pcm[i]=Math.round(Math.max(-1,Math.min(1,value/step))*32767)
 }
 return pcm
}

function stopRecording(){
 const c=capture;if(!c)return;
 quiet();abortCapture();set('record','● 跟读');
 const rate=c.ctx.sampleRate;
 const bounds=captureWindow(c,rate);
 if(!bounds){
  dirty=false;set('status','未检测到足够声音，请靠近麦克风重试');return
 }
 const [start,end]=bounds,raw=new Float32Array(end-start);
 let offset=0;
 for(const chunk of c.chunks){
  const next=offset+chunk.length;
  if(next>start&&offset<end)raw.set(chunk.subarray(Math.max(0,start-offset),end-offset),Math.max(0,offset-start));
  offset=next;if(offset>=end)break
 }
 const voice=enoughSpeech(c,rate)?c:fileVoice(raw,rate,briefReply(c,rate));
 if(!enoughSpeech(voice,rate)){
  dirty=false;set('status','未检测到足够声音，请靠近麦克风重试');return
 }
 voice.shadow=c.shadow;
 showTake(voice,rate,raw,false)
}
// Keep the full timeline for a very short imported recording. The
// light recognizer still gets just its speech window. Both views share
// storage, and word playback uses the same samples as local review.
function takeAudio(c,rate,raw,imported){
 const a=Math.max(0,Math.floor((c.begin-.3)*rate)),end=Math.min(raw.length,Math.ceil((c.end+.3)*rate));
 if(imported&&raw.length<=1.5*rate&&(a>0||end<raw.length)){
  const pcm=resample(raw,rate,0,raw.length);
  const start=Math.floor(a*16000/rate);
  return {pcm,speech:pcm.subarray(start,start+Math.floor((end-a)*16000/rate))}
 }
 const pcm=resample(raw,rate,a,end);
 return {pcm,speech:pcm}
}
function showTake(c,rate,raw,imported){
 const {pcm,speech}=takeAudio(c,rate,raw,imported);
 take={pcm,speech,imported,heard:'',note:'',model:'',flag:false,duration:c.end-c.begin,eligible:!c.shadow&&c.clipped/c.samples<.01&&speech.length>=4000};
 recordSource(take);
 $('pair').hidden=false;$('result').hidden=false;$('review').disabled=!take.eligible||!catalog.asr;
 $('mistake').disabled=true;set('heard','');set('advice','');
 set('report',(imported?'导入录音 ':'跟读 ')+(c.end-c.begin).toFixed(2)+' 秒'+(current().b?'　原片段 '+(current().b-current().a).toFixed(2)+' 秒':''));
 const masked=hidden;waiting=false;hidden=false;reveal();if(masked)list();
 set('status',!take.eligible?'同步或录音质量不足，仅供回听':'录音完成，可回听后自评');
 if(take.eligible&&$('power').value==='auto'&&catalog.asr)analyze('ASR');
 else set('review','本地识别')
}
function words(s){
 let text=s.toLowerCase().replace(/’/g,"'");
 if($('natural').checked)text=text.replace(/\b(0|[1-9]|1[0-9]|20)\b/g,n=>'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ')[+n]).replace(/\bcan't\b/g,'can not').replace(/\bcannot\b/g,'can not').replace(/\bwon't\b/g,'will not').replace(/n't\b/g,' not').replace(/'m\b/g,' am').replace(/'re\b/g,' are').replace(/'ll\b/g,' will').replace(/'ve\b/g,' have');
 return text.match(/[a-z0-9]+(?:'[a-z]+)?/g)||[]
}
function compare(en,text){
 const a=words(en),b=words(text);
 // Never infer meaning or issue word-level corrections from a weak match.
 // A missing or extra negative still deserves a replay, even on a two-word line.
 const polarity=arr=>arr.filter(w=>['not','no','never','cannot'].includes(w)||w.endsWith("n't")).length;
 const warning='否定词可能识别有误，请回听确认';
 const unclear='内容太短、太长或没有听清，建议自行对比';
 if(!a.length||!b.length||a.length>45||b.length>90)return unclear;
 const mismatch=polarity(a)!==polarity(b);
 if(a.length<3)return mismatch?warning:unclear;
 const m=Array.from({length:a.length+1},(_,i)=>Array.from({length:b.length+1},(_,j)=>i+j));
 for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)
  m[i][j]=Math.min(m[i-1][j]+1,m[i][j-1]+1,m[i-1][j-1]+Number(a[i-1]!==b[j-1]));
 let i=a.length,j=b.length,edits=[];
 if(!m[i][j])return '识别内容一致。再试一次不看字幕复述。';
 if(m[i][j]>Math.max(2,i*.45))return (mismatch?warning+' · ':'')+'差异较大，先核对台词或重新录制。';
 while(i||j){
  if(i&&j&&a[i-1]===b[j-1]){i--;j--;continue}
  const context=a.slice(Math.max(0,i-2),i+1).join(' ');
  if(i&&m[i][j]===m[i-1][j]+1)edits.unshift('未听清 '+a[--i]+'，重听「'+context+'」');
  else if(j&&m[i][j]===m[i][j-1]+1)edits.unshift('可能多读 '+b[--j]);
  else edits.unshift('原句 '+a[--i]+'，听到 '+b[--j])
 }
 if(mismatch)return warning+' · '+edits.slice(0,2).join(' · ');
 return edits.slice(0,2).join(' · ')
}
async function analyze(mode){
 if(!take||busy||saving||!take.eligible)return;
 if(recheck)return;
 $('precise').disabled=true;
 const id=++job,t=take;busy=true;quiet();
 $('record').disabled=true;$('review').disabled=true;
 set('status',typeof model!=='undefined'&&model?'正在本地识别…':'正在加载本地模型，首次可能较慢…');set('discard','停止分析');
 const waiting=setTimeout(()=>{if(id===job&&busy)set('status','仍在本地分析，可点「停止分析」保留录音并稍后重试。')},6000);
 try{
  const res=await api('listen/'+mode,t.speech||t.pcm);
  if(id!==job)return;
  if(res.error)throw Error(res.error);
  if(!res.text)throw Error('未能可靠识别，请自行回听');
  const differs=t.heard&&words(t.heard).join(' ')!==words(res.text).join(' ');
  t.heard=res.text;t.model=mode;t.flag=false;
  t.note=differs?'两次结果不同，请手动核对':current().flagged?'原台词待核，仅供对照':compare(current().en,t.heard);
  if(res.uncertain?.length)t.note='建议先回听「'+res.uncertain.join('、')+'」，模型对这些词把握较低。'+(t.note.startsWith('识别内容一致')?'':t.note);
  set('heard','听到 · '+t.heard);set('advice',t.note);set('status',(res.lite?'Moonshine Tiny':mode==='ASR'?'Qwen':'Whisper')+' · '+res.seconds+' 秒 · 仅供参考');
  set('model',res.lite?'Moonshine Tiny · 空闲 '+(location.hostname==='appassets.androidplatform.net'?15:20)+' 秒释放':'本次模型耗时 '+res.seconds+' 秒 · MLX 峰值 '+(res.peak/1073741824).toFixed(2)+' GiB · 进程采样峰值 '+(res.rss/1073741824).toFixed(2)+' GiB · 空闲约 60 秒释放');
  $('mistake').disabled=false
 }catch(e){if(id===job)set('status',e.message)}
 finally{
  clearTimeout(waiting);
  if(id===job){busy=false;$('precise').disabled=false;$('record').disabled=false;$('review').disabled=!!t.heard&&!catalog.turbo;
   set('review',t.heard?(catalog.turbo?'深度复核':'已识别'):'本地识别');set('discard','放弃本次')}
 }
}
$('review').onclick=()=>analyze(take?.heard?'turbo':'ASR');
$('discard').onclick=()=>{
 if(busy){job++;busy=false;$('precise').disabled=false;api('stop','');$('record').disabled=$('review').disabled=false;set('discard','放弃本次');set('status','已取消，可回听');return}
 if(!saving)reset()
};
$('mistake').onclick=()=>{if(!take||busy)return;take.flag=true;take.note='已标记识别有误';set('advice',take.note)};
// Keep the optional result and its timestamps local to this take. They are
// never a lesson correction, a video timestamp or part of saved practice.
let recheck=null,wordPlayer=null,wordChoice=null;
function stopWord(){
 const p=wordPlayer;wordPlayer=null;
 if(!p)return;
 p.source.onended=null;
 try{p.source.stop()}catch{}
 p.ctx.close().catch(()=>{})
}
function stopCheck(){
 const r=recheck;if(!r||r.stopping)return;
 r.stopping=true;
 $('precise').disabled=true;
 set('checkStatus','正在停止…');
 if(r.sent)fetch('/review/stop',{method:'POST',headers:r.headers,mode:'same-origin',credentials:'omit',keepalive:true,body:new Uint8Array()}).catch(()=>{})
}
function resetCheck(){
 stopCheck();wordChoice=null;
 $('wordList').replaceChildren();$('checkResult').hidden=$('wordStops').hidden=$('checkBasic').hidden=true;
 $('selectWord').setAttribute('aria-expanded','false');$('playWord').disabled=true;
 set('wordStatus','');set('checkText','');set('checkStatus','');set('precise','高精度复核');
 $('checkPanel').hidden=true
}
function recordSource(t){
 $('checkPanel').hidden=!catalog?.lite;
 set('checkSource','仅本机 · 当前句 · '+(t.imported?'导入的 WAV':'本次录音')+' · 第 '+(idx+1)+' 句');
 $('precise').disabled=!!recheck||busy||!t.eligible
}
function checkFallback(t,s){
 set('checkStatus',s);
 $('checkBasic').hidden=!catalog.asr||!t.eligible||!!t.heard;
 if(!t.heard)set('heard','暂无原结果')
}
function fillCheck(t,result){
 const list=$('wordList');list.replaceChildren();wordChoice=null;
 const tokens=result.words||[];
 let prev=0,count=0;
 for(const [i,[w,a,b]] of tokens.entries()){
  const el=node('button',w);
  el.type='button';el.lang='en';el.setAttribute('aria-pressed','false');
  const ok=!!w&&Number.isFinite(a)&&Number.isFinite(b)&&a>=prev&&b>a&&b<=t.pcm.length/16000+.00051;
  el.disabled=!ok;
  el.setAttribute('aria-label','第 '+(i+1)+' 词 '+w+(ok?' '+b.toFixed(3)+' 秒':'，无有效停点'));
  if(ok){
   count++;prev=b;
   el.onclick=()=>{
    if(t!==take)return;
    quiet();
    for(const other of list.children)other.setAttribute('aria-pressed',String(other===el));
    wordChoice={t,w,end:Math.min(t.pcm.length,Math.round(b*16000))};
    $('playWord').disabled=false;
    set('wordStatus','听到 '+w+' 停 · '+b.toFixed(3)+' 秒')
   }
  }
  list.append(el)
 }
 $('playWord').disabled=true;$('wordStops').hidden=true;$('selectWord').hidden=!count;
 $('selectWord').setAttribute('aria-expanded','false');
 set('heard',t.heard?'原结果 · 内置转写 · '+t.heard:'暂无原结果');
 set('checkText',result.text);$('checkResult').hidden=false;
 set('wordStatus','');set('checkStatus',count?(count===tokens.length?'复核完成':'部分词没有有效停点'):'这句没有可用的词级停点')
}
async function reviewTake(){
 if(recheck){stopCheck();return}
 if(!take||!take.eligible)return notify('先录一句或导入 WAV');
 if(busy||saving||capture||requesting)return;
 const t=take;
 if(location.hostname!=='127.0.0.1')return checkFallback(t,'此设备暂不支持高精度复核');
 quiet();releaseLocal();
 const key=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
 const r=recheck={headers:{'Content-Type':'application/octet-stream','X-Echo-Review':key}};
 const valid=()=>take===t&&r===recheck&&!document.hidden;
 set('precise','停止复核');$('checkBasic').hidden=true;$('review').disabled=true;
 set('checkStatus','正在准备本机复核…');
 const work=async lock=>{
  if(!lock)throw Error('另一窗口正在识别，请稍后再试');
  if(r.stopping||!valid())return;
  peer?.postMessage('release');
  set('checkStatus','正在复核这句…');
  r.sent=true;
  const res=await fetch('/review',{method:'POST',headers:r.headers,body:t.pcm,credentials:'omit',mode:'same-origin'});
  if(!valid()||r.stopping)return;
  if(!res.ok)throw Error(({503:'本机尚未配置高精度复核',409:'另一句正在复核，请稍后再试',504:'本机复核超时，请缩短录音'})[res.status]||'本机复核未完成，请重试');
  const result=await res.json();
  if(!valid()||r.stopping)return;
  if(!result.text)return checkFallback(t,'没听清这句，可先回听');
  fillCheck(t,result)
 };
 try{
  if(navigator.locks)await navigator.locks.request('echo-speech',{ifAvailable:true},work);
  else await work(true);
  if(valid()&&r.stopping)set('checkStatus','已停止')
 }catch(e){
  if(valid())checkFallback(t,r.stopping?'结果已忽略，仍在停止':e instanceof TypeError?'本机服务不可用，请重试':e.message)
 }finally{
  if(recheck===r){
   recheck=null;
   if(take===t){
    set('precise','高精度复核');$('precise').disabled=false;$('review').disabled=!!t.heard
   }else if(take)recordSource(take)
  }
 }
}
$('precise').onclick=reviewTake;
$('checkBasic').onclick=()=>{if(!busy&&!recheck&&take){$('checkBasic').hidden=true;analyze('ASR')}};
$('selectWord').onclick=()=>{
 const v=$('wordStops');v.hidden=!v.hidden;
 $('selectWord').setAttribute('aria-expanded',String(!v.hidden))
};
$('playWord').onclick=async()=>{
 const pick=wordChoice;if(!pick||pick.t!==take||busy||recheck)return;
 quiet();
 try{
  // The buffer itself ends at the selected sample. No polling, timer
  // overshoot, seek to an unrelated video, or speech beyond that word.
  const ctx=new AudioContext(),source=ctx.createBufferSource();
  const p=wordPlayer={source,ctx};
  const buf=ctx.createBuffer(1,pick.end,16000),v=buf.getChannelData(0);
  for(let i=0;i<v.length;i++)v[i]=pick.t.pcm[i]/32768;
  source.buffer=buf;source.playbackRate.value=Number($('speed').value);
  source.connect(ctx.destination);
  source.onended=()=>{
   if(p!==wordPlayer)return;
   stopWord();
   if(pick.t===take)set('wordStatus','已停在 '+pick.w+' 后')
  };
  await ctx.resume();
  if(p===wordPlayer){set('wordStatus','正在播放到 '+pick.w+'…');source.start()}
 }catch{stopWord();set('wordStatus','无法播放，请重试')}
};
for(const id of ['precise','selectWord','playWord','checkBasic','wordList'])
 $(id).addEventListener('keydown',e=>{if(e.repeat&&['Enter',' '].includes(e.key))e.preventDefault()});

function replay(pcm){
 quiet();
 const buf=new ArrayBuffer(44+pcm.byteLength),v=new DataView(buf);
 function ascii(i,s){for(const c of s)v.setUint8(i++,c.charCodeAt(0))}
 ascii(0,'RIFF');v.setUint32(4,buf.byteLength-8,true);ascii(8,'WAVEfmt ');v.setUint32(16,16,true);
 v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);
 v.setUint16(32,2,true);v.setUint16(34,16,true);ascii(36,'data');v.setUint32(40,pcm.byteLength,true);
 new Int16Array(buf,44).set(pcm);
 const a=activeAudio=new Audio(URL.createObjectURL(new Blob([buf],{type:'audio/wav'})));
 a.onended=()=>{if(a===activeAudio)quiet()};a.play().catch(()=>notify('无法回放'))
}
$('mine').onclick=()=>{if(take)replay(take.pcm)};
buttons('rating').forEach((btn,rating)=>btn.onclick=async()=>{
 if(capture||requesting||busy||saving)return notify('请先结束录音或分析');
 saving=true;
 try{
  quiet();const r=current();
  // Some supported WebViews have getRandomValues but no randomUUID.
  // Keep local keys at 32 hex characters, and unlock saving on any preparation failure.
  const bytes=new Uint8Array(16);
  try{crypto.getRandomValues(bytes)}catch{throw Error('暂时无法创建练习记录。录音仍可回听，请稍后重试。')}
  const id=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  const meta={id,line:line(r),en:r.en,role:r.role||'',title:course.title,rating,duration:take?.duration||0,keep:$('keep').checked,
   heard:take?.heard||'',model:take?.model||'',note:take?.note||'',flag:!!take?.flag};
  for(const k of ['vocab','meaning','correction','speaker'])meta[k]=$(k).value.trim();
  if(meta.correction)meta.en=meta.correction;
  if(meta.speaker)meta.role=meta.speaker;
  if(meta.correction&&meta.correction!==r.en)meta.note='已校对，请下次重新跟读';
  await api('save',new Blob([JSON.stringify(meta)+'\n',take?.pcm||'']));
  latest.set(meta.line,{...meta,stamp:Date.now()});
  dirty=false;saving=false;reset();
  if(!rating&&!inSequence()&&queue.length<minutes*3&&!queue.slice(idx+1).includes(r)&&idx+1<queue.length)queue.splice(idx+4,0,r);
  if(++idx>=queue.length)return goHomeConfirmed();
  render()
 }catch(e){notify(e.message)}finally{saving=false}
});
$('config').onclick=()=>{if(capture||requesting)return notify('请先结束录音');quiet();$('settings').showModal()};
$('release').onclick=async()=>{
 if(busy)$('discard').click();
 await api('stop','');set('released','已请求停止本机模型')
};
$('power').onchange=()=>{
 const value=$('power').value;
 if(value==='off')$('release').click();
 if(catalog?.lite)try{localStorage.setItem('echo.power',value)}catch{}
};
$('journal').onclick=async()=>{
 if(saving||!askLeave())return;
 reset();screen('history');await refresh();renderHistory()
};
let difficultOnly=false,wordbook=false;
$('notes').oninput=()=>{dirty=true};
$('wordbook').onclick=()=>{
 wordbook=!wordbook;difficultOnly=false;renderHistory()
};
$('difficult').onclick=()=>{
 wordbook=false;difficultOnly=!difficultOnly;set('difficult',difficultOnly?'显示全部':'只看困难句');renderHistory()
};
$('clearHistory').onclick=async()=>{
 if(!confirm('永久删除 Echo 2.x 的全部练习记录和录音？此操作无法撤销。'))return;
 quiet();await api('clear','confirm');await refresh();renderHistory()
};
function renderHistory(){
 const recent=log.filter(e=>Date.now()-e.stamp<7*86400000);
 set('summary','近 7 天 · '+recent.length+' 次练习 · '+recent.filter(e=>e.rating===3).length+' 次独立说出 · '+recent.filter(e=>e.flag).length+' 次识别反馈有误');
 const hard=[...latest.values()].filter(e=>e.rating<2);
 const wordsCount=new Map();
 for(const e of hard)for(const word of new Set(words(e.en).filter(w=>w.length>3)))wordsCount.set(word,1+(wordsCount.get(word)||0));
 const focus=[...wordsCount].filter(([w,n])=>n>=2).sort((a,b)=>b[1]-a[1]).slice(0,6);
 set('focus',hard.length+' 条困难句'+(focus.length?' · 常见词 '+focus.map(x=>x[0]).join(' / '):''));
 $('entries').replaceChildren();
 if(!log.length)$('entries').append(node('p','完成一句并自评，这里就会显示你的练习。'));
 set('wordbook',wordbook?'显示全部':'生词本');set('difficult',difficultOnly?'显示全部':'只看困难句');
 const visible=wordbook?[...latest.values()].filter(e=>e.vocab).reverse():difficultOnly?hard:log;
 if(wordbook&&!visible.length)$('entries').append(node('p','展开练习页的生词与台词校对，输入词语后自评保存。'));
 if(difficultOnly&&!hard.length&&log.length)$('entries').append(node('p','目前没有困难句'));
 if(visible.length>200)$('entries').append(node('p','显示最近 200 条，导出最多 5000 条'));
 for(const e of visible.slice(0,200)){
  const card=node('article',''),rail=node('div','');rail.className='rail';
  card.append(node('small',e.title+' · '+new Date(e.stamp).toLocaleString()+' · '+buttons('rating')[e.rating].textContent),node('p',e.en));
  if(e.vocab)card.append(node('strong',e.vocab+'　'+(e.meaning||'')));
  if(e.heard)card.append(node('p',e.heard+' · '+e.note));
  if(e.audio){
   const btn=node('button','回听');btn.onclick=async()=>replay(new Int16Array(await api('take/'+e.id)));rail.append(btn)
  }
  const prefix=e.line.split(':')[0];
  if(library[prefix]){
   const train=node('button','重练此句');
   train.onclick=async()=>{
    // Opening a lesson requires the same active home screen as a fresh start.
    quiet();chosen=prefix;screen('home');shelf();await $('start').onclick();
    if(chosen!==prefix||$('room').hidden)return;
    if(course.url&&e.line.startsWith(prefix+':s')){
     $('mode').selectedIndex=priorMode=4
    }
    all=true;schedule();let i=queue.findIndex(r=>line(r)===e.line);
    if(i<0&&stepMode()&&e.line.startsWith(prefix+':s')){
     // A previously joined pair may now be part of a longer sentence.
     const ids=e.line.slice(prefix.length+2).split('-');
     i=queue.findIndex(r=>r.parts&&ids.every(id=>r.id.slice(1).split('-').includes(id)))
    }
    if(i>=0)move(i);else notify('学习包已更新，原句无法定位')
   };rail.append(train)
  }
  const erase=node('button','删除');erase.onclick=async()=>{
   if(confirm('删除这条练习及其录音？')){quiet();await api('erase/'+e.id,'');await refresh();renderHistory()}
  };rail.append(erase);card.append(rail);$('entries').append(card)
 }
}
$('export').onclick=()=>{
 const a=node('a','');a.href=URL.createObjectURL(new Blob([JSON.stringify(log)],{type:'application/json'}));
 a.download='echo-recent-5000.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
};
function leave(){
 stopCheck();
 quiet();if(busy)$('discard').click();if(requesting||capture){reset();set('status','已停止采集，返回后请重新录制')}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)leave()});
window.addEventListener('pagehide',leave);
window.addEventListener('beforeunload',e=>{if(dirty||saving){e.preventDefault();e.returnValue=''}});
async function boot(){
 $('pair').hidden=true;
 set('date',new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'}));
 catalog=await api('catalog');
 for(const [key,title] of Object.entries(catalog.titles))library[key]={title,url:'/video/'+key};
 set('model',catalog.asr?'Qwen · 本机可用'+(catalog.turbo?'　Whisper · 可复核':''):'未发现本地模型，可使用录音、回听和自评。');
 if(location.hostname==='appassets.androidplatform.net'){
  set('export','复制记录');
  $('export').onclick=async()=>{
   try{await navigator.clipboard.writeText(JSON.stringify(log));notify('已复制文字记录，不包含录音')}catch{notify('系统未允许复制')}
  }
 }
 if(catalog.lite){
  try{
   const value=localStorage.getItem('echo.power');
   if(['auto','manual','off'].includes(value))$('power').value=value
  }catch{}
  set('date','离线版 · 本机存储');
  set('model','Moonshine Tiny 英语 · 离线识别，首次加载需数秒。记录保存在当前设备，清理应用或浏览器数据会删除记录。');
  $('review').textContent='离线识别'
 }else if(web){
  set('model','网页体验版 · 录音和练习仅保存在此浏览器，清除站点数据将删除记录。AI 转写需要 Mac 本地版和模型。');
  set('date','网页体验版 · 本机存储 · 仅自评');
  $('release').hidden=true;
 }
 if(!catalog.asr){$('review').hidden=$('mistake').hidden=true;$('power').value='off';$('power').disabled=true}
 await refresh();shelf();$('start').disabled=false;$('starting').hidden=true
}
boot().catch(()=>set('starting',web?'未能打开练习记录。请检查设备空间和本机存储权限，然后重新打开。':'无法连接本机服务，请重新打开 Echo'));
