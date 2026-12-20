'use strict';
// A static host serves encrypted files. Web Crypto opens them only in this tab.
(() => {
 const utf8=new TextEncoder();
 const revision='bcf39bbf5abb';
 async function derive(password,salt) {
   const base=await crypto.subtle.importKey('raw',utf8.encode(password),'PBKDF2',false,['deriveKey']);
   return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt},base,
     {name:'AES-GCM',length:256},false,['decrypt']);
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
 async function unlock(password) {
   if(!globalThis.crypto?.subtle)throw new Error('Unsupported');
   const controller=new AbortController();
   const source=await load('catalog.bin',controller.signal);
   const key=await derive(password,source.slice(0,16));
   const data=JSON.parse(new TextDecoder().decode(await open(key,'catalog.bin',source.subarray(16))));
   const groups=new Map(),pending=new Map(),owned=new Set();
   function url(bytes,type) {
     if(controller.signal.aborted)throw new DOMException('Locked','AbortError');
     const object=URL.createObjectURL(new Blob([bytes],{type}));
     owned.add(object);
     return object;
   }
   const revoke=u=>{if(owned.delete(u))URL.revokeObjectURL(u)};
   async function image(ref){
     const [name,index]=ref;
     if(!groups.has(name)) {
       if(!pending.has(name)) {
         const work=load(name,controller.signal).then(cipher=>open(key,name,cipher)).then(payload=>{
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
     const cipher=await load(name,signal,progress);
     if(signal.aborted)throw new DOMException('Closed','AbortError');
     const payload=await open(key,name,cipher);
     if(signal.aborted)throw new DOMException('Closed','AbortError');
     return url(payload,'video/mp4');
   }
   function clear(){
     controller.abort();
     owned.forEach(revoke);
     groups.clear();pending.clear();
   }
   return {data,image,movie,segment,revoke,clear};
 }
 globalThis.openFamilyAlbum=unlock;
})();
