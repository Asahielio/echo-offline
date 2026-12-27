'use strict';
// Run with node qa/negation.cjs on a copy. No browser, model or recordings.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'../src/ui.js'),'utf8');
const start=src.indexOf('function words('),end=src.indexOf('async function analyze(',start);
assert(start>0&&end>start);
const natural={checked:true},compare=vm.runInNewContext(src.slice(start,end)+'\ncompare',{$:id=>{assert.equal(id,'natural');return natural}});
const hint=/否定词可能识别有误/;
for(const checked of [true,false]){
 natural.checked=checked;
 for(const [ref,heard] of [["I can't","I can"],['I can','I can’t'],['No','Go'],['Never again','Again'],['I will wait','I will not wait']]){
    assert.match(compare(ref,heard),hint);
 }
 const far=compare('I did not choose the red box','She reads here every day');
 assert.match(far,hint);assert.match(far,/差异较大/);assert.doesNotMatch(far,/可能多读|未听清|原句 /);
 for(const [ref,heard] of [['I cannot drive',"I can't drive"],['Yes','Noon'],['','not'],['No',''],['No','x '.repeat(91)],['no '.repeat(46),'x'],['The trip was great','The trip was great']]){
   assert.doesNotMatch(compare(ref,heard),hint);
 }
 assert.match(compare("I did not choose the red box","I did choose the red box"),/未听清 not/);
 assert.match(compare('The box is blue','We went for a walk'),/^差异较大/);
}
console.log('PASS: negative marker omissions, insertions, weak matches, limits, contractions and nonnegative controls');
