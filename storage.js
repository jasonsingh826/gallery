'use strict';
// The catalog is public. Each entry has its own removable, public access document.
// The media here is open to every visitor while the corresponding document is published.
(() => {
 const utf8=new TextEncoder();
 const revision='album3';
 const accessRoot='https://raw.githubusercontent.com/jasonsingh826/gallery/';
 const privateFetch={credentials:'omit',referrerPolicy:'no-referrer'};
 async function getDocument(item) {
   if(item.access!=='open'||!/^[a-z]+-(?:photos|film)$/.test(item.id))throw Error('Entry is unavailable');
   const url=accessRoot+'access-'+item.id+'/access.json';
   for(let attempt=0;attempt<2;attempt++){
     const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),12000);
     try{
       const res=await fetch(url,{...privateFetch,signal:ctrl.signal,cache:'no-store'});
       if(!res.ok)throw Error('Unavailable');
       const descriptor=await res.json();
       if(descriptor.id!==item.id||descriptor.version!==revision)throw Error('Outdated entry');
       const bytes=Uint8Array.from(atob(descriptor.publicAccess),c=>c.charCodeAt(0));
       return await crypto.subtle.importKey('raw',bytes,{name:'AES-GCM'},false,['decrypt']);
     }catch(e){if(attempt)throw e}
     finally{clearTimeout(timeout)}
   }
 }
 async function open(key,name,cipher) {
   return crypto.subtle.decrypt({name:'AES-GCM',iv:cipher.subarray(0,12),additionalData:utf8.encode(name)},key,cipher.subarray(12));
 }
 async function load(name,signal,progress) {
   const response=await fetch(name+'?v='+revision,{signal,cache:'no-cache',credentials:'omit',referrerPolicy:'no-referrer'});
   if(!response.ok)throw new Error('Unavailable');
   const size=Number(response.headers.get('content-length'));
   if(!progress||!size||!response.body)return new Uint8Array(await response.arrayBuffer());
   const chunks=[], reader=response.body.getReader();
   let position=0;
   for(;;) {
     const {done,value}=await reader.read();
     if(done)break;
     chunks.push(value);position+=value.length;
     progress(Math.min(1,position/size));
   }
   const buf=new Uint8Array(position);let offset=0;
   for(const chunk of chunks){buf.set(chunk,offset);offset+=chunk.byteLength}
   return buf;
 }
 async function start(){
   const controller=new AbortController();
   const data=JSON.parse(new TextDecoder().decode(await load('albums.json',controller.signal)));
   const owners=new Map();
   for(const item of data.entries){
     owners.set(item.poster,item);
     if(item.kind==='video') owners.set(item.asset,item);
     else for(const photo of item.images){
       for(const [group] of [photo.mini,photo.src])owners.set(group,item);
     }
   }
   const groups=new Map(),pending=new Map(),owned=new Set();
   function url(bytes,type) {
     if(controller.signal.aborted)throw new DOMException('Locked','AbortError');
     const object=URL.createObjectURL(new Blob([bytes],{type}));
     owned.add(object);
     return object;
   }
   const revoke=u=>{if(owned.delete(u))URL.revokeObjectURL(u)};
   const documents=new Map();
   function getEntryKey(name){
     const item=owners.get(name);
     if(!item)throw Error('Unknown gallery entry');
     if(!documents.has(item.id)){
       documents.set(item.id,getDocument(item).catch(e=>{documents.delete(item.id);throw e}));
     }
     return documents.get(item.id);
   }
   async function cover(item){
     const [key,bytes]=await Promise.all([getEntryKey(item.poster),load(item.poster,controller.signal)]);
     return url(await open(key,item.poster,bytes),'image/webp');
   }
   async function image(ref){
     const [name,index]=ref;
     if(!groups.has(name)) {
       if(!pending.has(name)) {
         const work=Promise.all([getEntryKey(name),load(name,controller.signal)]).then(([key,cipher])=>open(key,name,cipher)).then(payload=>{
           const offsets=data.groups[name],out=[];
           for(let i=1;i<offsets.length;i++){
             out.push(url(new Uint8Array(payload,offsets[i-1],offsets[i]-offsets[i-1]),'image/webp'));
           }
           groups.set(name,out);
         });
         pending.set(name,work.finally(()=>pending.delete(name)));
       }
       await pending.get(name);
     }
     return groups.get(name)[index];
   }
   async function segment(asset,index,signal){
     if(!/^item-\d+\.bin$/.test(asset)||!Number.isInteger(index)||index<0)throw Error('Unknown film');
     const key=await getEntryKey(asset);
     const name='seg-a1-'+asset.slice(0,-4)+'-'+index+'.bin';
     const check=()=>{
       if(signal.aborted||controller.signal.aborted)throw new DOMException('Closed','AbortError');
     };
     for(let attempt=0;attempt<3;attempt++){
       check();
       const part=new AbortController(),stop=()=>part.abort();
       signal.addEventListener('abort',stop,{once:true});
       controller.signal.addEventListener('abort',stop,{once:true});
       const timeout=setTimeout(stop,attempt===0?12500:24500);
       try{
         const response=await fetch(name+'?v='+revision,{signal:part.signal,cache:attempt?'reload':'default',credentials:'omit',referrerPolicy:'no-referrer'});
         if(!response.ok)throw Error(String(response.status));
         const sealed=new Uint8Array(await response.arrayBuffer());
         check();
         const plain=new Uint8Array(await open(key,name,sealed));
         check();
         if(index)return {bytes:plain};
         const end=plain.indexOf(10);
         if(end<1||end>512)throw Error('Header');
         const meta=JSON.parse(new TextDecoder().decode(plain.subarray(0,end)));
         if(!Number.isInteger(meta.count)||meta.count<1||meta.count>5000||!(meta.duration>0))throw Error('Header');
         return {bytes:plain.subarray(end+1),...meta};
       }catch(e){
         check();
         if(attempt===2||e.message==='404')throw e;
         await new Promise(resolve=>setTimeout(resolve,350*(attempt+1)));
       }finally{
         clearTimeout(timeout);
         signal.removeEventListener('abort',stop);
         controller.signal.removeEventListener('abort',stop);
       }
     }
   }
   async function movie(name,signal,progress){
     const key=await getEntryKey(name);
     const cipher=await load(name,signal,progress);
     if(signal.aborted)throw new DOMException('Closed','AbortError');
     const payload=await open(key,name,cipher);
     if(signal.aborted)throw new DOMException('Closed','AbortError');
     return url(payload,'video/mp4');
   }
   function clear(){
     controller.abort();
     owned.forEach(revoke);
     groups.clear();pending.clear();documents.clear();
   }
   return {data,cover,image,movie,segment,revoke,clear};
 }
 globalThis.loadFamilyAlbums=start;
})();
