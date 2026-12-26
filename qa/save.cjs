'use strict';
// Use the packaged rating handlers with an older WebView API surface and controlled storage failures.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const js=fs.readFileSync(path.join(__dirname,'../src/ui.js'),'utf8');
const start=js.indexOf("buttons('rating').forEach"),end=js.indexOf("$('config').onclick=",start);
assert(start>0&&end>start);
function practice(provider){
 const buttons=Array.from({length:4},()=>({})),items=[],messages=[];
 const sample={id:2,en:'Two.',role:'Alex'};
 const state={capture:null,requesting:false,busy:false,saving:false,dirty:true,quiet(){},
  take:{heard:'two',duration:1.6,pcm:new Int16Array(25600)},inSequence:()=>false,current:()=>sample,line:()=>'demo:2',course:{title:'Example'},
  crypto:provider,buttons:()=>buttons,$:key=>key==='keep'?{checked:true}:{value:''},notify:m=>messages.push(m),
  api:async (route,blob)=>{
    assert.equal(route,'save');
    if(state.reject)throw Error('No storage');
    const bytes=Buffer.from(await blob.arrayBuffer()),i=bytes.indexOf(10);
    assert.equal(bytes.length-i-1,51200);
    items.push(JSON.parse(bytes.subarray(0,i).toString()))
  },latest:new Map(),reset(){},idx:0,queue:[sample,{}],render(){},goHomeConfirmed(){},Blob};
 vm.runInNewContext(js.slice(start,end),state);
 return {buttons,state,items,messages}
}
async function test(){
 const crypto=require('node:crypto').webcrypto;
 const prior={getRandomValues:a=>crypto.getRandomValues(a)};
 for(const provider of [prior,crypto]){
   const {buttons,state,items,messages}=practice(provider);
   await buttons[2].onclick();
   assert.equal(messages.length,0);
   assert(!state.saving&&!state.dirty);
   assert.equal(items.length,1);assert.match(items[0].id,/^[a-f0-9]{32}$/);
   assert.equal(items[0].heard,'two');assert.equal(items[0].rating,2);
   assert.equal(items[0].keep,true);
 }
 const {buttons,state,items,messages}=practice({getRandomValues:()=>{throw Error('Random source unavailable')}});
 await buttons[2].onclick();
 assert(!state.saving&&state.dirty&&state.take);assert.equal(items.length,0);assert(messages.length);
 state.crypto=prior;state.reject=true;
 await buttons[2].onclick();
 assert(!state.saving&&state.dirty&&state.take);assert.equal(items.length,0);
 state.reject=false;
 await Promise.all([buttons[2].onclick(),buttons[3].onclick()]);
 assert.equal(items.length,1);assert.equal(items[0].rating,2);assert(!state.saving&&!state.dirty);
 console.log('PASS rating, retained audio, old WebView, storage failure, retry and double tap');
}
test().catch(e=>{console.error(e);process.exitCode=1});
