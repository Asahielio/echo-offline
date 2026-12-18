// Static distribution. No service endpoints, analytics or remote speech.
let connection;
function openLocal(){
 if(!connection)connection=new Promise((resolve,reject)=>{
  const request=indexedDB.open('EchoStudio2',2);
  request.onupgradeneeded=e=>{
   const audio=request.result.createObjectStore('audio');
   if(e.oldVersion){
    const req=request.transaction.objectStore('logs').openCursor();
    req.onsuccess=()=>{
     const c=req.result;if(!c)return;
     const {pcm,...entry}=c.value;
     if(pcm){audio.put(pcm,entry.id);c.update(entry)}
     c.continue()
    };
    return
   }
   const store=request.result.createObjectStore('logs',{keyPath:'id'});
   store.createIndex('stamp','stamp');store.createIndex('line','line')
  };
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error)
 });
 return connection
}
async function deviceAPI(path,data){
 const lite=typeof localSpeech==='function';
 if(path==='catalog')return {titles:{},asr:lite,lite,turbo:false};
 if(lite&&path==='listen/ASR')return localSpeech(data);
 if(lite&&path==='stop')releaseLocal();
 if(path==='stop')return {};
 const db=await openLocal();
 let entry;
 if(path==='save'){
  const buf=await data.arrayBuffer(),i=new Uint8Array(buf).indexOf(10);
  entry=JSON.parse(new TextDecoder().decode(buf.slice(0,i)));
  const pcm=buf.slice(i+1);
  Object.assign(entry,{stamp:Date.now(),duration:entry.duration,audio:!!(entry.keep&&pcm.byteLength)});
  if(entry.audio)entry.pcm=pcm
 }
 return new Promise((resolve,reject)=>{
  let value={};
  const tx=db.transaction(['logs','audio'],entry||path==='clear'||path.startsWith('erase/')?'readwrite':'readonly');
  const store=tx.objectStore('logs'),audio=tx.objectStore('audio');
  tx.oncomplete=()=>resolve(value);
  tx.onabort=()=>reject(Error('设备存储不可用，请检查剩余空间或浏览器权限'));
  if(path==='history'){
   value=[];
   const req=store.index('stamp').openCursor(null,'prev');
   req.onsuccess=()=>{
    const cursor=req.result;if(!cursor||value.length>=5000)return;
    const {pcm,...row}=cursor.value;value.push(row);cursor.continue()
   }
  }else if(path.startsWith('take/')){
   const req=audio.get(path.slice(5));
   req.onsuccess=()=>{if(req.result)value=req.result;else tx.abort()}
  }else if(path==='clear'&&data==='confirm'){store.clear();audio.clear()}
  else if(path.startsWith('erase/')){store.delete(path.slice(6));audio.delete(path.slice(6))}
  else if(entry){
   if(entry.audio){audio.add(entry.pcm,entry.id);delete entry.pcm}
   store.add(entry);
   if(entry.audio){
    const req=store.index('line').getAll(entry.line);
    req.onsuccess=()=>{
     for(const row of req.result.filter(e=>e.audio).sort((a,b)=>b.stamp-a.stamp).slice(3)){
      audio.delete(row.id);row.audio=false;store.put(row)
     }
    }
   }
  }else tx.abort()
 })
}
