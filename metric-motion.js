// Set the authoritative text immediately; the effect only moves the new glyphs.
const media=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):null;
const jobs=new Map();
const isReduced=()=>media?.matches||document.documentElement.dataset.motion==='off';
const cancelAll=()=>{
  if(!isReduced())return;
  for(const animation of jobs.values())animation.cancel();
  jobs.clear();
};
if(typeof MutationObserver==='function'&&typeof document!=='undefined'){
  media?.addEventListener('change',cancelAll);
  new MutationObserver(cancelAll).observe(document.documentElement,{attributes:true,attributeFilter:['data-motion']});
}
const amount=text=>/^-?\d[\d.\s]*[đ%]$/.test(text)?Number(text.replace(/[^\d-]/g,'')):null;
export function setMetric(id,text){
  const el=document.getElementById(id);
  if(!el)return;
  el.setAttribute?.('data-metric-motion','');
  if(el.textContent===text)return;
  const previous=el.textContent;
  jobs.get(el)?.cancel();
  jobs.delete(el);
  el.textContent=text;
  const next=amount(text),before=amount(previous);
  if(next===null||!el.animate||isReduced()||!el.closest('.page.active')||el.closest('[hidden]'))return;
  // Do not replay a private number after revealing it.
  if(before===null&&previous!=='—')return;
  const shift=before!==null&&next<before?-1:1;
  const job=el.animate([
    {opacity:.46,transform:'translateY('+(.38*shift)+'em) scaleY(.95)'},
    {opacity:1,transform:'translateY(0) scaleY(1)'}
  ],{duration:before===null?220:270,easing:'cubic-bezier(.2,.65,.32,1)'});
  job.id='wallet-metric';
  jobs.set(el,job);
  const release=()=>{if(jobs.get(el)===job)jobs.delete(el);};
  job.onfinish=release;
  job.oncancel=release;
}
