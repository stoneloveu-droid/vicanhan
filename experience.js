import { confirmAction } from './ui-utils.js?v=55b00c8ab85e';

/* Motion and accessible interactions; no financial state lives here. */
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.dataset.motion==='off';
document.documentElement.dataset.motion=localStorage.getItem('vn_motion')||'on';
window.toggleMotion=function(on){document.documentElement.dataset.motion=on?'on':'off';localStorage.setItem('vn_motion',on?'on':'off');};
const motionToggle=document.getElementById('motion-toggle');if(motionToggle)motionToggle.checked=!reduced();
document.addEventListener('pointerdown',event=>{
  if(reduced()||!event.target.closest('button,.ni,.quick-action,.chip,.sett-row'))return;
  const dot=document.createElement('i');dot.className='ripple-dot';dot.style.left=event.clientX+'px';dot.style.top=event.clientY+'px';document.body.appendChild(dot);setTimeout(()=>dot.remove(),560);
},{passive:true});
function accessibleControls(root=document){
  root.querySelectorAll('[onclick]:not(button):not(a):not(input):not(label):not(.modal-bg),.mpbtn').forEach(el=>{
    if(el.classList.contains('drag-handle'))return;
    el.setAttribute('role','button');if(!el.hasAttribute('tabindex'))el.tabIndex=0;
  });
  document.querySelectorAll('.ni').forEach(el=>el.setAttribute('aria-current',el.classList.contains('active')?'page':'false'));
  root.querySelectorAll('button').forEach(el=>{
    if(!el.textContent.trim()&&!el.hasAttribute('aria-label'))el.setAttribute('aria-label',el.title||'Quay lại');
  });
}
document.addEventListener('keydown',e=>{
  if(document.getElementById('bank-picker')?.open)return;
  if((e.key==='Enter'||e.key===' ')&&e.target.matches('[role=button]')){e.preventDefault();e.target.click();}
  if(e.key==='Escape'){const open=[...document.querySelectorAll('.modal-bg.open')].at(-1);if(open)window.closeModal(open.id);}
  if(e.key==='Tab'){
    const open=[...document.querySelectorAll('.modal-bg.open')].at(-1);if(!open)return;
    const items=[...open.querySelectorAll('button,input,select,textarea,[tabindex="0"]')].filter(el=>el.getClientRects().length&&!el.disabled);
    const first=items[0],last=items.at(-1);
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
  }
});
const sheetDrafts=new WeakMap();
const draftSheets=new Set(['modal-txn','modal-debt','modal-fin','modal-saving','modal-loanbook','modal-balance-note']);
function sheetSnapshot(modal){
 return JSON.stringify([modal.querySelector('.tt-btn.active-in,.tt-btn.active-out')?.id,
   ...[...modal.querySelectorAll('input,select,textarea')].map(input=>input.type==='checkbox'?input.checked:input.value)]);
}
document.querySelectorAll('.modal-bg').forEach(modal=>{
  modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');
  const title=modal.querySelector('.mtitle,.mptitle');if(title){if(!title.id)title.id=modal.id+'-title';modal.setAttribute('aria-labelledby',title.id);}
  let wasOpen=false,opener=null,pendingFocus=0;
  new MutationObserver(()=>{
    const open=modal.classList.contains('open');if(open===wasOpen)return;wasOpen=open;
    cancelAnimationFrame(pendingFocus);
    if(open){
      opener=document.activeElement;
      if(draftSheets.has(modal.id)){
        const body=modal.querySelector('.txn-sheet-body,.md-scroll,.calm-sheet-body');
        if(body)body.scrollTop=0;
        sheetDrafts.set(modal,sheetSnapshot(modal));
      }
      accessibleControls(modal);
      pendingFocus=requestAnimationFrame(()=>{
        if(modal.classList.contains('open')&&!modal.contains(document.activeElement))
          modal.querySelector('input,select,button,[tabindex="0"]')?.focus({preventScroll:true});
      });
    }else if(opener?.isConnected&&!document.querySelector('.modal-bg.open')&&!document.getElementById('bank-picker')?.open){
      opener.focus({preventScroll:true});
    }
  }).observe(modal,{attributes:true,attributeFilter:['class']});
});
let drag=null;
document.addEventListener('pointerdown',e=>{
  const handle=e.target.closest('#modal-txn .txn-sheet-head,.calm-sheet-head,.mhandle');if(!handle||drag||!e.isPrimary||e.button!==0)return;
  const sheet=handle.closest('.msheet,.mpsheet'),modal=sheet?.closest('.modal-bg');
  if(!modal?.classList.contains('open')||document.body.classList.contains('saving')||document.getElementById('ca-ok'))return;
  drag={handle,sheet,modal,id:e.pointerId,start:e.clientY,dy:0,frame:0};
  handle.setPointerCapture(e.pointerId);
});
document.addEventListener('pointermove',e=>{
  if(drag?.id!==e.pointerId)return;
  drag.dy=Math.max(0,e.clientY-drag.start);
  if(!drag.frame)drag.frame=requestAnimationFrame(()=>{
    if(!drag)return;
    drag.frame=0;drag.sheet.style.transform='translateY('+drag.dy+'px)';
  });
});
function endDrag(e,cancel=false){
  if(drag?.id!==e.pointerId)return;
  const {sheet,modal,dy,frame}=drag;drag=null;cancelAnimationFrame(frame);sheet.style.transform='';
  const easeBack=()=>{
    if(dy>0&&!reduced()&&sheet.animate)sheet.animate([{transform:'translateY('+dy+'px)'},{transform:'translateY(0)'}],{duration:170,easing:'cubic-bezier(.15,.7,.3,1)'});
  };
  if(!modal.classList.contains('open'))return;
  if(cancel||dy<85){easeBack();return;}
  if(sheetDrafts.has(modal)&&sheetSnapshot(modal)!==sheetDrafts.get(modal)){
    easeBack();
    confirmAction(modal.id==='modal-txn'?'Bỏ thay đổi chưa lưu của giao dịch này?':'Bỏ thay đổi chưa lưu?',()=>window.closeModal(modal.id));
    return;
  }
  window.closeModal(modal.id);
}
document.addEventListener('pointerup',endDrag);
document.addEventListener('pointercancel',e=>endDrag(e,true));
document.addEventListener('lostpointercapture',e=>endDrag(e,true));
const previous=new WeakMap();
document.addEventListener('wallet:render',()=>{
  const page=document.querySelector('.page.active');
  if(!page)return;
  accessibleControls(page);
  for(const el of page.querySelectorAll('.available-card strong,.tk3-val,.dsr-val')){
    if(el.hasAttribute('data-metric-motion'))continue;
    const value=el.textContent,old=previous.get(el);
    previous.set(el,value);
    if(old!==undefined&&old!==value&&!reduced()&&el.animate)el.animate([{opacity:.73},{opacity:1}],{duration:150});
  }
});
document.addEventListener('click',e=>{
  if(document.body.classList.contains('saving')&&e.target.closest('button,[onclick]')){e.preventDefault();e.stopImmediatePropagation();}
},true);
accessibleControls();

let swipe=null;
const tabs=['home','paid','txn','report','settings'];
document.addEventListener('pointerdown',e=>{
 if(!e.isPrimary||e.pointerType!=='touch'||!e.target.closest('.page.active>.scroll')||e.target.closest('button,a,input,select,textarea,summary,canvas,[onclick],.drag-handle,.wa-rail,#wa-calendar'))return;
 swipe={x:e.clientX,y:e.clientY,page:document.body.dataset.page,id:e.pointerId};
},{passive:true});
document.addEventListener('pointerup',e=>{
 if(swipe?.id!==e.pointerId)return;
 const dx=e.clientX-swipe.x,dy=e.clientY-swipe.y,index=tabs.indexOf(swipe.page);
 if(Math.abs(dx)>85&&Math.abs(dx)>2.25*Math.abs(dy)&&swipe.page===document.body.dataset.page&&index>=0&&!document.querySelector('.modal-bg.open')&&!document.body.classList.contains('saving')){
   const next=index+(dx<0?1:-1);if(tabs[next])window.switchPage(tabs[next]);
 }
 swipe=null;
},{passive:true});
document.addEventListener('pointercancel',()=>{swipe=null;});
