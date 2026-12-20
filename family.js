'use strict';
(() => {
 const $=id=>document.getElementById(id);
 const make=(tag,parent,cls,text)=>{
   const n=document.createElement(tag);
   if(cls)n.className=cls;
   if(text)n.textContent=text;
   if(parent)parent.append(n);
   return n;
 };
 const control=(parent,text,cls)=>{
   const b=make('button',parent,cls);b.type='button';b.setAttribute('aria-label',text);return b;
 };
 const visible=(id,on)=>$(id).hidden=!on;
 const pressed=(id,on)=>$(id).setAttribute('aria-pressed',String(on));
 const pref=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch{}};
 const page=document.documentElement,dialog=$('viewer'),gate=$('gate');
 function theme(dark){
   page.dataset.theme=dark?'dark':'light';
   pressed('theme',dark);
   document.querySelector('meta[name=theme-color]').content=dark?'#141414':'#fdfdfb';
 }
 theme(pref('portfolio-ink')==='dark');
 $('theme').onclick=()=>{theme(page.dataset.theme!=='dark');pref('portfolio-ink',page.dataset.theme)};
 let current=null,session=0,opened=null,currentButton=null,photoIndex=0,opener=null,serial=0,stream=null,movieURL=null,mediaStreamURL=null;
 let gridSerial=0,request=0,swipeStart;
 const say=(msg,bad=false)=>{const m=$('message');m.textContent=msg;m.classList.toggle('error',bad)};
 function reveal(yes){
   $('secret').type=yes?'text':'password';
   $('reveal').setAttribute('aria-label',yes?'Hide password':'Show password');
   $('reveal').querySelector('use').setAttribute('href',yes?'#hide':'#eye');
 }
 $('reveal').onclick=()=>reveal($('secret').type==='password');
 function promptGallery(){
   if(!gate.open)gate.showModal();
   $('secret').focus({preventScroll:true});
 }
 function dismiss(){
   lock(false);
   // Return to the originating tab, including its hash, or use About for direct visits.
   const home=new URL('../',location.href);
   if(document.referrer && new URL(document.referrer).origin===home.origin &&
      new URL(document.referrer).pathname===home.pathname && history.length>1){
     history.back();
   }else location.replace(home.href);
 }
 $('dismiss').onclick=dismiss;
 gate.addEventListener('cancel',ev=>{ev.preventDefault();dismiss()});
 gate.addEventListener('click',ev=>{
   if(ev.target!==gate)return;
   const box=gate.getBoundingClientRect();
   if(ev.clientX<box.left||ev.clientX>box.right||ev.clientY<box.top||ev.clientY>box.bottom)dismiss();
 });
 $('enter').disabled=false;
 $('entry').addEventListener('submit',async ev=>{
   ev.preventDefault();
   if($('enter').disabled||!$('secret').value.trim())return;
   const epoch=++session;
   $('enter').disabled=true;
   $('enter').textContent='Unlocking…';
   let vault;
   say('');
   try{
     vault=await openFamilyAlbum($('secret').value);
     if(epoch!==session){vault.clear();return}
     current=vault;
     $('secret').value='';reveal(false);
     await buildShelf(epoch);
     if(epoch!==session)return;
     gate.close();visible('lock',true);
     document.body.classList.add('unlocked');
     toShelf(false);
   }catch(err){
     vault?.clear();
     if(epoch!==session)return;
     current=null;
     $('cards').replaceChildren();$('summary').textContent='';
     if(err.name==='OperationError'){
       say('Incorrect password. Please try again.',true);
       $('secret').focus();$('secret').select();
     }else if(err.message==='Unsupported')say('Open this link in Safari or Chrome over HTTPS.',true);
     else say('The gallery couldn’t load. Check your connection and try again.',true);
   }finally{
     if(epoch===session){$('enter').textContent='Unlock';$('enter').disabled=false}
   }
 });
 function lock(prompt=true){
   ++session;++gridSerial;++request;
   stopViewer();
   if(dialog.open)dialog.close();
   current?.clear();current=null;opened=null;opener=null;currentButton=null;
   ['cards','grid'].forEach(id=>$(id).replaceChildren());
   ['summary','title','pos','shoot-info','shoot-title','status','secret'].forEach(id=>$(id).textContent='');
   document.body.classList.remove('unlocked');
   $('entry').reset();$('secret').value='';reveal(false);
   $('enter').disabled=false;$('enter').textContent='Unlock';say('');
   visible('shelf',false);visible('shoot',false);visible('lock',false);
   if(prompt)promptGallery();
   window.scrollTo(0,0);
 }
 $('lock').onclick=()=>lock();
 $('gallery').onclick=ev=>{
   ev.preventDefault();
   if(!current){promptGallery();return}
   if(!document.getElementById('shelf').hidden||opened)toShelf();
 };
 window.addEventListener('pagehide',()=>lock(false));
 window.addEventListener('pageshow',e=>{if(e.persisted)lock()});
 promptGallery();
 const count=(n,singular,plural)=>n+' '+(n===1?singular:plural);
 function toShelf(focus=true){
   ++gridSerial;opened=null;
   visible('shelf',true);visible('shoot',false);$('grid').replaceChildren();
   if(focus&&currentButton?.isConnected)currentButton.focus({preventScroll:true});
   else $('shelf-title').focus({preventScroll:true});
   window.scrollTo(0,0);
 }
 async function buildShelf(epoch){
   const entries=current.data.entries, photos=entries.filter(i=>i.kind==='photos').length;
   $('summary').textContent=[photos&&count(photos,'photo album','photo albums'),(entries.length-photos)&&count(entries.length-photos,'film','films')].filter(Boolean).join(' · ');
   const posters=await Promise.all(entries.map(item=>current.image(item.poster)));
   if(epoch!==session)return;
   $('cards').replaceChildren();
   entries.forEach((item,i)=>{
     const album=item.kind==='photos';
     const meta=album?[item.date,item.place,count(item.images.length,'photo','photos')].filter(Boolean).join(' · '):item.date+' · '+item.length;
     const b=control($('cards'),(album?'Open ':'Play ')+item.title+', '+meta,album?'entry photo-album':'entry');
     const cover=make('span',b,album?'photo':'photo film');
     const img=make('img',cover);
     img.alt='';img.src=posters[i];img.draggable=false;
     const cap=make('span',b,'caption'),names=make('span',cap,'labels');
     make('span',names,'title',item.title);
     make('span',names,'sub',meta);
     const icon=make('span',cap,'round');
     icon.innerHTML=album?'<svg class="ico" aria-hidden="true"><use href="#stack"/></svg>':'<svg class="ico" aria-hidden="true"><use href="#play"/></svg>';
     b.onclick=()=>{currentButton=b;if(album)openShoot(item);else playFilm(item,b)};
   });
 }
 $('up').onclick=$('back').onclick=()=>toShelf();
 $('start').onclick=()=>{window.scrollTo(0,0);$('shoot-title').focus({preventScroll:true})};
 function layout(dense){
   $('grid').classList.toggle('dense',dense);pressed('wide',!dense);pressed('small',dense);
 }
 $('wide').onclick=()=>{layout(false);pref('family-size','large')};
 $('small').onclick=()=>{layout(true);pref('family-size','small')};
 layout(pref('family-size')==='small');
 async function openShoot(item){
   const run=++gridSerial;
   opened=item;
   visible('shoot',true);visible('shelf',false);
   $('shoot-title').textContent=item.title;
   $('shoot-info').textContent=[item.date,item.place,count(item.images.length,'photo','photos')].filter(Boolean).join(' · ');
   const grid=$('grid');grid.replaceChildren();
   const msg=make('p',grid,'loading','Opening photos…');msg.setAttribute('role','status');
   window.scrollTo(0,0);$('shoot-title').focus({preventScroll:true});
   try{
     const thumbs=await Promise.all(item.images.map(frame=>current.image(frame.mini)));
     if(run!==gridSerial)return;
     grid.replaceChildren();
     item.images.forEach((frame,i)=>{
       const b=control(grid,'Open photo '+(i+1)+' of '+item.images.length,frame.wide?'wide':'');
       const img=make('img',b);
       img.alt='';img.loading=i<8?'eager':'lazy';img.decoding='async';img.src=thumbs[i];img.draggable=false;
       b.onclick=()=>{startViewer(item,b,true);showPhoto(i)};
     });
   }catch{
     if(run!==gridSerial)return;
     msg.textContent='Unable to load the photos.';
     const button=make('button',msg,'retry','Try again');
     button.onclick=()=>openShoot(item);
   }
 }
 function startViewer(item,b,photos){
   opener=b;$('title').textContent=item.title;$('pos').textContent='';$('status').textContent='';
   visible('controls',photos);visible('retry',false);
   dialog.showModal();$('close-view').focus({preventScroll:true});
 }
 function stopViewer(){
   ++serial;++request;
   stream?.abort();stream=null;
   const video=$('content').querySelector('video');
   if(video){video.onerror=video.onpause=video.onplaying=video.onwaiting=video.oncanplay=video.onended=video.onloadedmetadata=null;video.pause();video.removeAttribute('src');video.load()}
   if(movieURL)current?.revoke(movieURL);
   if(mediaStreamURL)URL.revokeObjectURL(mediaStreamURL);
   mediaStreamURL=null;movieURL=null;swipeStart=null;
   $('retry').textContent='Try again';
   $('content').replaceChildren();$('status').textContent='';$('title').textContent='';$('pos').textContent='';
   $('retry').onclick=null;visible('retry',false);
 }
 dialog.addEventListener('close',()=>{
   if(dialog.open)return;
   stopViewer();
   if(opener?.isConnected)opener.focus({preventScroll:true});
   opener=null;
 });
 $('close-view').onclick=$('overview').onclick=()=>dialog.close();
 function error(message,callback){$('status').textContent=message;visible('retry',true);$('retry').onclick=callback}
 async function showPhoto(index){
   if(!current||!opened||!dialog.open)return;
   const n=opened.images.length;
   photoIndex=(index+n)%n;
   const which=photoIndex,j=++serial,frame=opened.images[which];
   $('pos').textContent=(which+1)+' / '+n;visible('retry',false);$('status').textContent='';
   const mini=$('grid').children[which].querySelector('img').cloneNode();
   mini.loading='eager';mini.alt='Photo '+(which+1);
   $('content').replaceChildren(mini);
   try{
     const src=await current.image(frame.src);
     if(j!==serial||!dialog.open)return;
     const img=new Image();img.src=src;img.alt=mini.alt;img.className='full';img.draggable=false;
     await img.decode();
     if(j!==serial||!dialog.open)return;
     $('content').replaceChildren(img);
     if(!navigator.connection?.saveData&&which+1<n)current.image(opened.images[which+1].src).catch(()=>{});
   }catch{
     if(j===serial&&dialog.open)error('Full size couldn’t load.',()=>showPhoto(which));
   }
 }
 $('next').onclick=()=>showPhoto(photoIndex+1);
 $('prev').onclick=()=>showPhoto(photoIndex-1);
 dialog.addEventListener('keydown',e=>{
   if(!opened||e.metaKey||e.ctrlKey||e.altKey)return;
   const dest={ArrowLeft:photoIndex-1,ArrowRight:photoIndex+1,Home:0,End:opened.images.length-1};
   if(Object.hasOwn(dest,e.key)){e.preventDefault();showPhoto(dest[e.key])}
 });
 $('stage').addEventListener('touchstart',e=>{
   swipeStart=opened&&e.touches.length===1&&!(window.visualViewport?.scale>1.05)?e.touches[0]:null;
 },{passive:true});
 $('stage').addEventListener('touchcancel',()=>{swipeStart=null},{passive:true});
 $('stage').addEventListener('touchend',e=>{
   const start=swipeStart;swipeStart=null;
   if(!start||e.touches.length||!e.changedTouches.length||!opened)return;
   const dx=e.changedTouches[0].clientX-start.clientX,dy=e.changedTouches[0].clientY-start.clientY;
   if(Math.abs(dx)>Math.max(40,1.45*Math.abs(dy)))showPhoto(photoIndex+(dx>0?-1:1));
 },{passive:true});
 function playFilm(item,b){
   opened=null;
   startViewer(item,b,false);
   const vault=current,poster=b.querySelector('img').src;
   function run(whole=false,offset=0){
     stopViewer();
     const id=++request,controller=stream=new AbortController(),signal=controller.signal;
     const alive=()=>id===request&&dialog.open&&current===vault&&!signal.aborted;
     $('title').textContent=item.title;$('pos').textContent=item.length;
     const status=$('status'),button=$('retry');
     const video=make('video',$('content'));
     video.controls=true;video.playsInline=true;video.preload='auto';video.poster=poster;
     video.setAttribute('aria-label',item.title+' · '+item.date);
     let started=false,blocked=false,failed=false,watchdog;
     const resetTimer=()=>{clearTimeout(watchdog);watchdog=null};
     const act=(label,action)=>{
       button.textContent=label;button.onclick=action;visible('retry',false);
       if(label)visible('retry',true);
     };
     function failure(){
       if(!alive()||failed)return;
       const at=video.currentTime||offset||0;
       failed=true;resetTimer();
       if(!whole){run(true,at);return}
       controller.abort();
       status.textContent='Couldn’t load the film. Check your connection.';
       act('Try again',()=>run(false,at));
     }
     const arm=()=>{
       resetTimer();
       if(!failed&&!blocked)watchdog=setTimeout(failure,whole?55000:29000);
     };
     signal.addEventListener('abort',resetTimer,{once:true});
     const play=()=>{
       if(!alive())return;
       blocked=false;act('',null);arm();
       if(video.readyState<3)status.textContent='Loading film…';
       else status.textContent='';
       video.play().catch(e=>{
         if(!alive()||failed||!video.paused)return;
         if(e.name==='NotSupportedError'||video.error){failure();return}
         blocked=true;resetTimer();status.textContent='';
         act('Play film',play);
       });
     };
     video.onerror=failure;
     video.onplaying=()=>{
       if(!alive())return;
       started=true;blocked=false;resetTimer();act('',null);status.textContent='';
     };
     video.onwaiting=()=>{
       if(alive()&&started&&!video.paused&&!blocked){status.textContent='Buffering…';arm()}
     };
     video.onpause=()=>{if(alive()&&started&&!failed){resetTimer();status.textContent=''}};
     video.onended=()=>{if(alive()){resetTimer();status.textContent=''}};
     video.oncanplay=()=>{
       if(alive()&&!started&&video.paused&&!failed){
          blocked=true;resetTimer();status.textContent='';act('Play film',play);
       }
     };
     if(offset)video.onloadedmetadata=()=>{if(alive()&&video.duration>offset)video.currentTime=offset};
     status.textContent=whole?'Opening full video…':'Loading film…';
     arm();
     const progress=r=>{
       if(!alive()||started||blocked)return;
       arm();status.textContent='Loading film · '+Math.round(r*100)+'%';
     };
     async function original(){
       const url=await vault.movie(item.asset,signal,progress);
       if(!alive()){vault.revoke(url);return}
       movieURL=url;video.src=url;play();
     }
     async function segmented(){
       const Source=window.MediaSource;
       let source,ready;
       if(Source&&typeof Source.isTypeSupported==='function'){
         source=new Source();
         ready=new Promise(resolve=>{
           source.addEventListener('sourceopen',()=>resolve(true),{once:true});
           signal.addEventListener('abort',()=>resolve(false),{once:true});
         });
         mediaStreamURL=URL.createObjectURL(source);
         video.src=mediaStreamURL;
         // Request playback during the original click, before the first fetch.
         play();
       }
       const piece=i=>vault.segment(item.asset,i,signal);
       const first=await piece(0);
       if(!alive())return;
       const {count,duration,mime}=first;
       let buffer;
       if(source){
         if(!Source.isTypeSupported(mime))throw Error('Unsupported stream');
         if(!(await ready)||!alive())return;
         buffer=source.addSourceBuffer(mime);source.duration=duration;
       }
       const assembled=[];
       const append=bytes=>new Promise((resolve,reject)=>{
         function finish(event){
           buffer.removeEventListener('updateend',finish);
           buffer.removeEventListener('error',finish);
           buffer.removeEventListener('abort',finish);
           signal.removeEventListener('abort',finish);
           if(event.type==='updateend')resolve();
           else reject(Error('Append interrupted'));
         }
         buffer.addEventListener('updateend',finish);
         buffer.addEventListener('error',finish);
         buffer.addEventListener('abort',finish);
         signal.addEventListener('abort',finish,{once:true});
         buffer.appendBuffer(bytes);
       });
       // Bounded look-ahead. Always append in chronological order.
       const queue=[Promise.resolve(first)];
       for(let i=0;i<count;i++){
         while(queue.length<Math.min(count,i+3))queue.push(piece(queue.length).catch(e=>({error:e})));
         const part=await queue[i];queue[i]=null;
         if(!alive())return;
         if(part.error)throw part.error;
         if(buffer)await append(part.bytes);
         else assembled.push(part.bytes);
         if(!alive())return;
         if(!buffer)progress((i+1)/count);
       }
       if(!alive())return;
       if(source){if(source.readyState==='open')source.endOfStream()}
       else{
         mediaStreamURL=URL.createObjectURL(new Blob(assembled,{type:'video/mp4'}));
         video.src=mediaStreamURL;play();
       }
     }
     (whole?original():segmented()).catch(failure);
   }
   run();
 }
})();
