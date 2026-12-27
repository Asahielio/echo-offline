// The only input from the page is a mono 16 kHz take. Never prime the model with the lesson.
import * as ort from './ort.wasm.min.mjs';
ort.env.wasm.numThreads=1;
ort.env.wasm.proxy=false;
ort.env.wasm.wasmPaths=new URL('.',self.location.href).href;
ort.env.logLevel='error';
const T=ort.Tensor;
let encoder,decoder,tokens,cacheKeys,stepOutputs,updates,firstKeys;
async function load(name){
 const response=await fetch(name,{mode:'same-origin',credentials:'omit',cache:'no-store'});
 if(!response.ok)throw Error('asset');
 return response
}
async function session(name){
 const bytes=new Uint8Array(await (await load(name)).arrayBuffer());
 return ort.InferenceSession.create(bytes,{executionProviders:['wasm'],executionMode:'sequential',enableCpuMemArena:false,enableMemPattern:false})
}
async function init(){
 tokens=await (await load('./tokens.json')).json();
 encoder=await session('./encoder_model_quantized.onnx');
 decoder=await session('./decoder_model_merged_quantized.onnx');
 if(encoder.inputNames.length!==1||decoder.inputNames.length!==27||tokens.length!==32768)throw Error('shape');
 cacheKeys=decoder.inputNames.filter(k=>k.startsWith('past_key_values.'));
 // Cross-attention is fixed after the first token. Reuse it, and avoid
 // transferring its unused outputs back from WASM on each decoder step.
 firstKeys=cacheKeys.map(k=>[k,k.replace('past_key_values.','present.')]);
 updates=firstKeys.filter(([k])=>k.includes('.decoder.'));
 stepOutputs=['logits',...updates.map(([,k])=>k)];
 self.postMessage({type:'ready'})
}
function decode(ids){
 let text='',bytes=[];
 function flush(){if(bytes.length){text+=new TextDecoder().decode(Uint8Array.from(bytes));bytes=[]}}
 for(const id of ids){
  const t=tokens[id];
  if(/^<0x[0-9A-F]{2}>$/.test(t)){bytes.push(parseInt(t.slice(3,5),16));continue}
  flush();text+=t.replace(/▁/g,' ')
 }
 flush();return text.trim()
}
// Reject flat audio (DC, test tones, steady hiss) before decoding. No pitch or identity is inferred.
function variableLevel(pcm){
 let lo=Infinity,hi=0,active=0;
 for(let i=0;i+320<=pcm.length;i+=320){
  let sq=0;
  for(let j=i;j<i+320;j++)sq+=pcm[j]*pcm[j];
  lo=Math.min(lo,sq);hi=Math.max(hi,sq);if(sq>=320*92*92)active++
 }
 // A very faint transient needs sustained evidence before automatic ASR.
 // Leave the recording available for deliberate local review.
 if(pcm.length<=24000&&hi<320*196*196&&active<15)return false;
 return hi>=320*96*96&&hi>lo*1.9
}
function suspectLoop(ids){
 const n=ids.length;
 for(let len=1;len<=Math.min(8,Math.floor(n/4));len++){
  if(len*4<8)continue;
  let i=n-1;
  while(i>=n-len*3&&ids[i]===ids[i-len])i--;
  if(i<n-len*3)return true
 }
 return n>=8&&ids.slice(-8).every(v=>v===ids[n-1])
}
// Subword confidence is only a listening hint. Never mark pronunciation correct or incorrect from it.
function listenAgain(ids,confidence){
 const hints=[];let word='',weak=false;
 const save=()=>{if(weak&&/^[a-z][a-z'’-]{1,26}$/i.test(word))hints.push(word)};
 for(let i=0;i<ids.length;i++){
  const t=tokens[ids[i]];
  if(t.startsWith('▁')){save();word='';weak=false}
  const letters=t.replace(/[▁.,!?":;]/g,'');
  if(letters){word+=letters;if(confidence[i]<.36)weak=true}
 }
 save();return [...new Set(hints)].slice(0,3)
}
// Padding across a steady broadband background creates an abrupt noise step.
// Compare the quietest 20 ms of first differences with average signal power.
function useContext(pcm){
 let total=0,floor=Infinity,frames=0;
 for(let i=0;i+320<=pcm.length;i+=320){
  let d=0;
  for(let j=i;j<i+320;j++){
   const x=pcm[j],delta=j===i?0:x-pcm[j-1];
   d+=delta*delta;total+=x*x
  }
  floor=Math.min(floor,d);frames++
 }
 return floor*frames<total*.01
}
async function transcribe(pcm){
 if(!(pcm instanceof Int16Array)||pcm.length<4000||pcm.length>240000)throw Error('samples');
 if(!variableLevel(pcm))return {text:"",uncertain:[]};
 // Keep the saved take unchanged. Test signal quality on real samples before
 // adding context. Limit work on long clips, slow devices and invalid output.
 if(pcm.length>236800||!useContext(pcm))return infer(pcm);
 const start=performance.now();
 const first=await infer(pcm,1600,1600);
 const elapsed=performance.now()-start;
 if(pcm.length>128000||elapsed>1500)return first;
 if(!first.text)return infer(pcm);
 // One cheap second look for a low-confidence result. Refuse a large
 // change in word count. No reference words, second model or concurrency.
 // Keep the second pass for clearly uncertain long takes on fast
 // desktops. Android only retries a nonempty result for a short reply.
 const short=pcm.length<=24000;
 if(elapsed>500||!(first.score<(short?-.5:-.55)))return first;
 const count=s=>(s.toLowerCase().replace(/’/g,"'").match(/[a-z0-9]+(?:'[a-z]+)?/g)||[]).length;
 const n=count(first.text);
 // Avoid re-decoding long or already word-dense takes. The lightweight
 // retry is for likely omissions, not an unconditional second opinion.
 if(!short&&(self.location.hostname==='appassets.androidplatform.net'||pcm.length>80000||
     n<5||n*16000>pcm.length*3.2))return first;
 const alt=await infer(pcm,640,1920);
 if(!alt.text||!(alt.score>first.score+.05))return first;
 const m=count(alt.text);
 return n&&m*2>=n&&m<=Math.max(3,2*n)?alt:first
}
async function infer(pcm,left=0,right=0){
 const values=new Float32Array(left+pcm.length+right);
 for(let i=0;i<pcm.length;i++)values[i+left]=pcm[i]/32768;
 const hidden=(await encoder.run({input_values:new T('float32',values,[1,values.length])})).last_hidden_state;
 const input=BigInt64Array.of(BigInt(1));
 const args={encoder_hidden_states:hidden,input_ids:new T('int64',input,[1,1]),
  use_cache_branch:new T('bool',Uint8Array.of(0),[1])};
 const empty=new T('float32',new Float32Array(0),[1,8,0,36]);
 for(const k of cacheKeys)args[k]=empty;
 const ids=[],confidence=[];
 const limit=Math.min(144,Math.ceil(values.length/16000*9)+12);
 for(let i=0;i<limit;i++){
  if(i===1)args.use_cache_branch=new T('bool',Uint8Array.of(1),[1]);
  const out=i?await decoder.run(args,stepOutputs):await decoder.run(args);
  const logits=out.logits.data;
  let id=0;
  for(let j=1;j<logits.length;j++)if(logits[j]>logits[id])id=j;
  if(id===2)break;
  if(!Number.isFinite(logits[id])||!tokens[id]||id<3||i+1===limit)return {text:'',uncertain:[]};
  let s=0;
  for(let j=0;j<logits.length;j++)if(logits[j]>logits[id]-16)s+=Math.exp(logits[j]-logits[id]);
  ids.push(id);confidence.push(1/s);input[0]=BigInt(id);
  if(suspectLoop(ids))return {text:'',uncertain:[]};
  for(const [k,name] of i?updates:firstKeys)args[k]=out[name]
 }
 const text=decode(ids);
 const score=confidence.reduce((s,v)=>s+Math.log(Math.max(.000001,v)),0)/(confidence.length||1);
 return {text,uncertain:listenAgain(ids,confidence),score}
}
self.onmessage=async e=>{
 const {id,pcm}=e.data;
 try{const {text,uncertain}=await transcribe(pcm);self.postMessage({type:'result',id,text,uncertain})}
 catch{self.postMessage({type:'error',id})}
};
init().catch(()=>{self.postMessage({type:'error'})});
