'use strict';
// Test the source the installer ships. Every line below is a synthetic parser input.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const js=fs.readFileSync(path.resolve(__dirname,'../src/ui.js'),'utf8');
function section(from,to){
 const i=js.indexOf(from),j=js.indexOf(to,i+1);assert(i>0&&j>i);return js.slice(i,j)
}
const {parse,cueWindow}=vm.runInNewContext(
 section('function cueText(', "$('add').onclick=")+section('function cueWindow(', 'function playMedia(')+'\n({parse,cueWindow})');
const part=s=>parse('WEBVTT\r\n\r\n1\r\n00:00.350 --> 00:02.300 align:start\r\n'+s)[0];
const cases=[
 ['<v Clerk>Ask &amp; tell.</v>','Clerk','Ask & tell.'],
 [' <v.side 活动主持><i>Next!</i></v>','活动主持','Next!'],
 ['<i><v José 李>On time.</v></i>','José 李','On time.'],
 ['角色 2： Now.','角色 2','Now.'],['<v A>Go</v>\n<v B>Wait</v>','','Go Wait'],
 ['<v Robin>Now: who?</v>','Robin','Now: who?'],
 ['<v A>Left.</v> <v A>Right.</v>','A','Left. Right.'],
 ['<v A>Try &lt;this&gt;.</v>','A','Try <this>.'],
 ['https://example.invalid','','https://example.invalid'],
 ['2:30 tomorrow.','','2:30 tomorrow.'],
 ['R. O’Neil: Test.','R. O’Neil','Test.']
];
for(const [s,actor,text] of cases){
 const {a,b,en,role,id}=part(s);assert.deepEqual([a,b,en,role,id],[.35,2.3,text,actor,0])
}
assert.equal(parse('1\n00:00:03,000 --> 00:00:01,000\nNo.').length,0);
assert.equal(parse('A: Good.\rB: Right.').length,2);
const r={a:102,b:104.5};
for(const [prior,begin,end,at] of [[undefined,102,102,102],
 [{a:0,b:2},0,2,102],[{a:97,b:102},97,101.92,102],
 [{a:85,b:97},92,97,102],[{a:102,b:105},102,102,102]]){
 const {a,b,stop}=cueWindow(r,prior,true);
 assert.deepEqual([a,b,stop],[begin,end,at]);assert(b<=stop&&stop===r.a)
}
const {a,b,stop}=cueWindow(r,null,false);assert.deepEqual([a,b,stop],[102,104.5,104.5]);
console.log('PASS voice cues, mixed speakers, Unicode, VTT entities, first line, long gaps and adjacent lines');
const {tailLimit,followTail}=vm.runInNewContext(section('function tailLimit(', 'function playMedia(')+'\n({tailLimit,followTail})');
const clip={a:1,b:3,role:'A'};
assert.equal(tailLimit(clip,{a:4,role:'A'}),3.2);
for(const next of [null,{a:4,role:'B'},{a:3.24,role:'A'},{a:2.9,role:'A'}])
 assert.equal(tailLimit(clip,next),3);
const tail=(s,t,x)=>followTail(s,t,3,3.2,x);
const init=()=>({low:Infinity,high:0,samples:0,last:0,soft:0,extending:false});
for(const value of [0,.001,.014]){
 const state=init();for(const t of [2.88,2.92,2.97])assert(tail(state,t,value));
 assert(!tail(state,3,value))
}
const state=init();
for(const [t,x] of [[2.88,.02],[2.92,.01],[2.97,.03],[3,.025],[3.04,.002]])assert(tail(state,t,x));
assert(!tail(state,3.06,.002));assert(!tail(state,3.2,.04));
console.log('PASS tail guard, quiet and constant levels, decay and hard cap');
