// Feed labelled PCM without providing the reference transcript to the model.
window.qaSample=async function(b64,route){
 const bytes=Uint8Array.from(atob(b64),v=>v.charCodeAt(0));
 const ctx=new OfflineAudioContext(1,16000,16000);
 const buf=await ctx.decodeAudioData(bytes.buffer);
 const pcm=Int16Array.from(buf.getChannelData(0),x=>Math.min(32767,Math.max(-32768,Math.round(x*32768))));
 // A separate diagnostic, never part of the clean-speech score or production bundle.
 let clipped=0,mixedDb;
 if(route==='snr15'){
   const noise=new Float32Array(pcm.length);
   let seed=(0x137b2a01^pcm.length)>>>0,signal=0,energy=0;
   for(let i=0;i<pcm.length;i++){
     seed=(Math.imul(seed,1664525)+1013904223)>>>0;
     noise[i]=seed/2147483648-1;
     signal+=pcm[i]*pcm[i];energy+=noise[i]*noise[i]
   }
   if(!signal||!energy)throw Error('Silent input');
   const gain=Math.sqrt(signal/(energy*10**1.5));
   let delta=0;
   for(let i=0;i<pcm.length;i++){
     const value=Math.round(pcm[i]+gain*noise[i]);
     const bounded=Math.min(32767,Math.max(-32768,value));
     if(bounded!==value)clipped++;
     delta+=(bounded-pcm[i])**2;
     pcm[i]=bounded
   }
   mixedDb=+(10*Math.log10(signal/delta)).toFixed(3);
 }
 if(route==='direct'||route==='snr15'){
   const start=performance.now(),r=await localSpeech(pcm);
   return {seconds:+r.seconds,text:r.text,ms:Math.round(performance.now()-start),...(mixedDb===undefined?{}:{mixedDb,clipped})}
 }
 const prev=navigator.mediaDevices.getUserMedia;
 let ac,track;
 navigator.mediaDevices.getUserMedia=async()=>{
   ac=new AudioContext();
   const dest=ac.createMediaStreamDestination(),src=ac.createBufferSource();
   src.buffer=buf;src.connect(dest);await ac.resume();src.start(ac.currentTime+0.5);
   track=dest.stream.getTracks()[0];
   return dest.stream
 };
 try{
  $('record').click();
  const start=performance.now();
  while((busy||capture||requesting)&&performance.now()-start<43000)await new Promise(ok=>setTimeout(ok,80));
  return {text:take?.heard||'',duration:take?.duration||0,ms:Math.round(performance.now()-start),state:$('status').textContent,ended:track?.readyState==='ended'}
 }finally{navigator.mediaDevices.getUserMedia=prev;if(ac)await ac.close()}
};
true;
