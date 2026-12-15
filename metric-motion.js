// Presentation only: the ledger value stays exact text; the clock is decorative.
const media=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):null;
const jobs=new Map();
const reduced=()=>media?.matches||document.documentElement.dataset.motion==='off';
const isAmount=text=>typeof text==='string'&&/^-?\d[\d.\s]*[đ%]$/.test(text);
function finish(el){
  const job=jobs.get(el);
  if(!job)return;
  jobs.delete(el);
  for(const animation of job.animations)animation.cancel();
  if(job.readout.parentNode===el)el.replaceChildren(document.createTextNode(job.text));
}
const cancelAll=()=>{if(reduced())for(const el of jobs.keys())finish(el);};
function roll(el,text,down=false){
  if(jobs.has(el)||!el.animate||!isAmount(text)||reduced()||!el.closest('.page.active')||el.closest('[hidden]'))return;
  const frame=document.createElement('span'),face=document.createElement('span'),tape=document.createElement('span');
  frame.className='metric-clock';face.className='metric-clock-face';face.textContent=text;
  tape.className='metric-clock-tape';tape.setAttribute('aria-hidden','true');
  const columns=[];
  for(const [i,glyph] of [...text].entries()){
    const col=document.createElement('span');
    col.className='metric-clock-cell';col.dataset.glyph=glyph;tape.append(col);
    if(!/\d/.test(glyph)){col.dataset.punctuation='';continue;}
    const reel=document.createElement('span');reel.className='metric-clock-reel';col.append(reel);
    const steps=3+i%3,dir=down?-1:1;
    for(let j=0;j<=steps;j++){
      const row=document.createElement('span');
      row.className='metric-clock-glyph';row.dataset.glyph=String((Number(glyph)+dir*(j-steps)+20)%10);
      if(down)reel.prepend(row);else reel.append(row);
    }
    columns.push({reel,steps,i});
  }
  if(!columns.length)return;
  frame.append(face,tape);el.replaceChildren(frame);
  const animations=columns.map(({reel,steps,i})=>{
    const offset='translateY(-'+100*steps+'%)',neutral='translateY(0)';
    const a=reel.animate([{transform:down?offset:neutral},{transform:down?neutral:offset}],{
      duration:340+Math.min(i,9)*12,easing:'cubic-bezier(.18,.62,.32,1)',fill:'both'
    });
    a.id='wallet-clock';return a;
  });
  const job={readout:frame,text,animations};
  jobs.set(el,job);
  Promise.allSettled(animations.map(a=>a.finished)).then(()=>{if(jobs.get(el)===job)finish(el);});
}
if(typeof MutationObserver==='function'&&typeof document!=='undefined'){
  media?.addEventListener('change',cancelAll);
  new MutationObserver(cancelAll).observe(document.documentElement,{attributes:true,attributeFilter:['data-motion']});
  let lastPage=null;
  document.addEventListener('wallet:render',()=>{
    const page=document.querySelector('.page.active');
    if(lastPage===page)return;
    lastPage=page;
    for(const el of jobs.keys())if(!page?.contains(el))finish(el);
    if(!page||reduced())return;
    // Read geometry before writing reels, and skip clipped/under-dock values.
    const scroll=page.querySelector('.scroll')?.getBoundingClientRect();
    const dock=document.querySelector('#bnav')?.getBoundingClientRect();
    const floor=matchMedia('(max-width: 1023px)').matches&&dock?.height?dock.top:innerHeight;
    const visible=Array.from(page.querySelectorAll('[data-metric-motion]')).filter(el=>{
      const rect=el.getBoundingClientRect();
      return isAmount(el.textContent)&&rect.height&&rect.top<Math.min(scroll?.bottom??innerHeight,floor)
        &&rect.bottom>Math.max(0,scroll?.top??0);
    }).slice(0,11);
    for(const el of visible)roll(el,el.textContent);
  });
}
export function setMetric(id,text){
  const el=document.getElementById(id);
  if(!el)return;
  el.setAttribute?.('data-metric-motion','');
  if(el.textContent===text)return;
  const previous=el.textContent;
  finish(el);
  el.textContent=text;
  // Never put hidden values, placeholders or previously masked values in the reel.
  if(!el.animate||!isAmount(text)||!isAmount(previous))return;
  const asNumber=value=>Number(value.replace(/[^\d-]/g,''));
  roll(el,text,asNumber(text)<asNumber(previous));
}
