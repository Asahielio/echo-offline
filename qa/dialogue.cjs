'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'../src/ui.js'),'utf8');
const s=src.slice(src.indexOf('function sentenceRows('),src.indexOf('function schedule('));
const {sentenceRows,leadFor}=vm.runInNewContext(s+'\n({sentenceRows,leadFor})');
const row=(id,en,role='',a=id,b=a+.9)=>({id,en,role,a,b});
const text=[row(0,'When I'),row(1,'came back,'),row(2,'it was dark.'),row(3,'Another line.')];
const joined=sentenceRows(text);
assert.equal(joined.length,2);
assert.equal(joined[0].id,'s0-1-2');
assert.equal(joined[0].en,'When I came back, it was dark.');
assert.equal(joined[0].b,2.9);
assert.equal(joined[1],text[3]);assert.equal(text[0].en,'When I');
for(const [a,b] of [['Wait.','please'],['OK?','yes'],['Wait','Next'],['[pause]','and'],['Go','- now']])
 assert.equal(sentenceRows([row(0,a),row(1,b)]).length,2);
for(const b of [row(1,'please','B'),row(1,'please','',1.5),row(1,'please','',.5),row(1,'please','',1,8.1)])
 assert.equal(sentenceRows([row(0,'Help'),b]).length,2);
assert.equal(sentenceRows([row(0,'If you...'),row(1,'...want to.')])[0].en,'If you want to.');
assert.equal(sentenceRows([row(0,'If you …'),row(1,'… want to.')])[0].en,'If you want to.');
for(const [a,b] of [['Wait...','next'],['Wait…','…Next'],['Wait.','...next']])
 assert.equal(sentenceRows([row(0,a),row(1,b)]).length,2);
const lead=rs=>leadFor(rs.at(-1),new Map(rs.map((r,i)=>[r,rs[i-1]])));
const a=row(0,'Ask','A'),b=row(1,'So','B'),c=row(2,'Then','B');
assert.equal(lead([a]),undefined);assert.equal(lead([a,b]),a);
assert.equal(lead([a,b,c]),a);assert.equal(lead([b,c]),b);
const u=row(0,'Reading');
assert.equal(lead([u,b,c]),u);
assert.equal(lead([a,row(1,'short','B',10),row(2,'back','B',11)]).id,1);
assert.equal(lead([a,row(1,'Repeat','B',1),row(2,'return','B',8)]).id,1);
console.log('PASS sentence boundaries, separate ids, original cues and role context');
assert.equal(sentenceRows([row(0,'If only...'),row(1,'...I knew.','',1.3,9.6)]).length,1);
assert.equal(sentenceRows([row(0,'Say'),row(1,'hello','',1.22)]).length,1);
assert.equal(sentenceRows([row(0,'Say'),row(1,'hello','',1.23)]).length,2);
for(const r of [row(1,'...I knew.','',1.31),row(1,'...I knew.','B',1.25),row(1,'...I knew.','',1.2,10.1),{...row(1,'...I knew.'),flagged:true}])
 assert.equal(sentenceRows([row(0,'If only...'),r]).length,2);
const un=row(1,'Unknown','',1,1.5),gap=row(1,'After','',4,4.6),overlap=row(1,'Across','',.8,1.4);
assert.equal(lead([a,un,c]),a);
assert.equal(lead([a,gap,row(2,'Return','B',5)]),gap);
assert.equal(lead([a,overlap,c]),overlap);
assert.equal(lead([b,un,c]),un);
assert.equal(lead([a,un,row(2,'Return','B',6.95)]),un);
console.log('PASS matched ellipses, bounded exchanges and ambiguous leads');
assert.equal(lead([a,row(1,'Long enough'),c]).id,1);
assert.equal(lead([a,b,row(2,'Brief','',2,2.4),row(3,'Back','B')]).id,2);

// Strong continuation can bridge a pause, including the standalone 'I'.
// Preserve the endpoints of existing groups even when extending them.
const leading=row(0,'I said that','A',0,.9);
const linked=row(1,'I would return.','A',1.35,3);
assert.equal(sentenceRows([leading,linked])[0].id,'s0-1');
for(const candidate of [{...linked,role:'B'},{...linked,flagged:true},{...linked,a:1.4},{...linked,a:.75},{...linked,b:10.1}])
 assert.equal(sentenceRows([leading,candidate]).length,2);
const bridge=[row(0,'We learned'),row(1,'how to','',1.3,2),row(2,'swim.','',2.08,3)];
const joinedBridge=sentenceRows(bridge);
assert.equal(joinedBridge[0].id,'s0-1-2');
assert.equal(joinedBridge[0].en,'We learned how to swim.');
assert.equal(joinedBridge[0].b,3);
console.log('PASS intact prior group, lexical bridge, speaker and overlap fences');
