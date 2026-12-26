// Feed labelled PCM without providing the reference transcript to the model.
window.qaSample=async function(b64,route){
 const bytes=Uint8Array.from(atob(b64),v=>v.charCodeAt(0));
 const ctx=new OfflineAudioContext(1,16000,16000);
 const buf=await ctx.decodeAudioData(bytes.buffer);
 const pcm=Int16Array.from(buf.getChannelData(0),x=>Math.min(32767,Math.max(-32768,Math.round(x*32768))));
 if(route==='direct'){
   const start=performance.now(),r=await localSpeech(pcm);
   return {seconds:+r.seconds,text:r.text,ms:Math.round(performance.now()-start)}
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
