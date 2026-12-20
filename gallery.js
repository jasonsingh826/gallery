'use strict';
(() => {
 const $=s=>document.querySelector(s);
 const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Singapore',hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'});
 const tick=()=>{if(!document.hidden&&window.innerWidth>930)$('time').textContent=clock.format(new Date())};
 tick();setInterval(tick,1000);
 document.addEventListener('visibilitychange',tick);
 window.addEventListener('resize',tick);
 const buttons=document.querySelectorAll('.modes button');
 const layout=list=>{
   $('main').classList.toggle('compact',list);
   buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===Number(list))));
 };
 let list=true;
 try{list=localStorage.getItem('gallery-view')!=='cover'}catch{}
 layout(list);
 buttons.forEach((b,i)=>b.onclick=()=>{
   layout(i===1);
   try{localStorage.setItem('gallery-view',i?'list':'cover')}catch{}
 });
 document.querySelectorAll('.modes').forEach(m=>m.hidden=false);
})();
