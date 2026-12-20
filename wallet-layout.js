import { glyph } from './entry-icons.js?v=55b00c8ab85e';
const stage=document.querySelector('#wallet-stage');
const home=document.querySelector('#page-home');
const motion=matchMedia('(prefers-reduced-motion: reduce)');
const scroller=document.querySelector('#page-finance > .scroll');
let activeRuntime=null,pending=false,failed=false,mountSerial=0;
let stageVisible=true;
const canMove=()=>!motion.matches&&document.documentElement.dataset.motion!=='off';
const show=()=>home?.classList.contains('active')&&!document.hidden&&stageVisible;
const syncScene=async()=>{
  if(!show()||!canMove()){
    mountSerial++;
    activeRuntime?.stop();return;
  }
  if(activeRuntime){activeRuntime.resume();return;}
  if(pending||failed)return;
  pending=true;const current=++mountSerial;
  try{
    const {mountWallet}=await import('./wallet-scene.js?v=55b00c8ab85e');
    if(current===mountSerial&&show()&&canMove())activeRuntime=mountWallet(stage,()=>show()&&canMove());
  }catch{
    stage.dataset.scene='fallback';failed=true;
  }finally{
    pending=false;
    if(current!==mountSerial&&show()&&canMove())queueMicrotask(syncScene);
  }
};
if(stage){
  new IntersectionObserver(([entry])=>{stageVisible=entry.isIntersecting;syncScene();},{threshold:.12}).observe(stage);
  new MutationObserver(syncScene).observe(document.documentElement,{attributes:true,attributeFilter:['data-motion','data-theme']});
  document.addEventListener('wallet:render',syncScene);
  document.addEventListener('visibilitychange',syncScene);
  motion.addEventListener?.('change',syncScene);
  window.addEventListener('pagehide',()=>{activeRuntime?.dispose();activeRuntime=null;});
  window.addEventListener('pageshow',syncScene);
}
const smooth=()=>canMove()?'smooth':'instant';
const groupIcon={income:'income',expense:'expense',td:'card',tc:'loan'};
document.querySelectorAll('.group-jumps button').forEach(button=>{
  button.insertAdjacentHTML('afterbegin',glyph(groupIcon[button.dataset.jump]));
  button.onclick=()=>{
    const group=document.getElementById('group-'+button.dataset.jump);
    if(!group)return;
    group.scrollIntoView({block:'start',behavior:smooth()});
    group.focus({preventScroll:true});
    document.querySelectorAll('.group-jumps button').forEach(b=>b.removeAttribute('aria-current'));
    button.setAttribute('aria-current','true');
  };
});
if(scroller){
 const activate=()=>{
   const nav=scroller.querySelector('.group-bar');
   const y=nav.getBoundingClientRect().bottom+12;
   const sections=[...scroller.querySelectorAll('section[id^=group-]')];
   const current=sections.findLast(a=>a.getBoundingClientRect().top<=y)||sections[0];
   scroller.querySelectorAll('.group-jumps button').forEach(b=>{
     if('group-'+b.dataset.jump===current.id)b.setAttribute('aria-current','true');else b.removeAttribute('aria-current');
   });
 };
 let positionFrame=0;
 scroller.addEventListener('scroll',()=>{
   if(!positionFrame)positionFrame=requestAnimationFrame(()=>{positionFrame=0;activate();});
 },{passive:true});
 document.addEventListener('wallet:render',()=>{if(document.getElementById('page-finance').classList.contains('active'))activate();});
}

for(const [id,kind] of [['preview-expense-toggle','limit']]){
 const item=document.getElementById(id);if(item)item.firstElementChild?.insertAdjacentHTML('afterbegin',glyph(kind));
}

document.querySelectorAll('[data-ui-icon]').forEach(el=>{el.innerHTML=glyph(el.dataset.uiIcon);});
for(const id of ['modal-fin','modal-saving','modal-loanbook','modal-wallet','modal-balance-note','modal-share-qr','modal-share-txn','modal-debt-detail']){
 const sheet=document.querySelector('#'+id+' > .msheet');
 const handle=sheet?.querySelector(':scope>.mhandle'),title=sheet?.querySelector(':scope>.mtitle'),foot=sheet?.querySelector(':scope>.mbtns');
 if(!sheet||!handle||!title||!foot||sheet.classList.contains('calm-sheet'))continue;
 const body=document.createElement('div'),head=document.createElement('header');
 head.className='calm-sheet-head';body.className='calm-sheet-body';
 body.tabIndex=0;body.setAttribute('aria-label','Nội dung');
 sheet.classList.add('calm-sheet');foot.classList.add('calm-sheet-foot');
 const nodes=[...sheet.childNodes].filter(n=>n!==handle&&n!==title&&n!==foot);
 head.append(handle,title);body.append(...nodes);sheet.replaceChildren(head,body,foot);
}
