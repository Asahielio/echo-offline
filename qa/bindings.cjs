'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'..','src','portable','static-bindings.js'),'utf8');
const released=[];
const api=vm.runInNewContext(code+'\n({createNamedFunction,craftInvokerFunction,__emval_get_method_caller})',{
 makeLegalFunctionName:s=>s.replace(/\W/g,'_'),
 throwBindingError(message){throw Error(message)},
 runDestructors(stack){while(stack.length){const p=stack.pop();stack.pop()(p)}},
 __emval_lookupTypes:(n,t)=>{assert.equal(n,t.length);return t},
 __emval_addMethodCaller:call=>call
},{contextCodeGeneration:{strings:false,wasm:false}});
const Pair=api.createNamedFunction('new pair',function(a,b){this.sum=a+b});
assert.equal(Pair.name,'new_pair');assert.equal(new Pair(9,3).sum,12);
const out={name:'double',fromWireType:v=>v/2};
const scalar={toWireType:(stack,n)=>n*2,destructorFunction:null};
const add=api.craftInvokerFunction('add',[out,null,scalar,scalar],null,(p,x,y)=>p+x+y,6);
assert.equal(add(3,8),14);assert.equal(add.length,2);assert.throws(()=>add(1),/expects 2/);
const self={toWireType:(d,r)=>r.wire,destructorFunction:n=>released.push(n)};
const put=api.craftInvokerFunction('store',[{name:'void'},self,scalar],{},(p,r,n)=>{assert.deepEqual([p,r,n],[7,9,12]);return 22},7);
assert.equal(put.call({wire:9},6),undefined);assert.deepEqual(released,[9]);
const object={toWireType:(d,n)=>{d.push(x=>released.push(x),n);return n}};
api.craftInvokerFunction('drop',[{name:'void'},null,object,object],null,()=>{},0)(21,42);
assert.deepEqual(released,[9,42,21]);
const read={readValueFromPointer:i=>i+10,argPackAdvance:8,deleteObject:x=>released.push(x)};
const getter=api.__emval_get_method_caller(3,[scalar,read,read]);
assert.equal(getter({v:4,op(a,b){return this.v+a+b}},'op',[],2),72);
assert.deepEqual(released,[9,42,21,12,20]);
console.log('PASS static worker bindings, receiver, arity, ownership and return conversion without dynamic code');
