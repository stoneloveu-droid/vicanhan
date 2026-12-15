// Uses the existing route/ARIA state; never handles taps or alters the ledger.
const nav=document.getElementById('bnav');
const wheel=nav?.querySelector('.tab-wheel');
if(wheel){
  const glyph=wheel.querySelector('.tab-wheel__glyph');
  const mobile=matchMedia('(max-width: 1023px)');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let target=null,shown=null,x=0,angle=0,frame=0;
  const draw=(left,rotation)=>{
    x=left; angle=rotation;
    nav.style.setProperty('--wheel-x',left+'px');
    nav.style.setProperty('--wheel-angle',rotation+'deg');
  };
  const show=button=>{
    if(shown===button)return;
    shown=button;
    const shape=button.querySelector('.ni-ico svg');
    glyph.replaceChildren(...(shape?[shape.cloneNode(true)]:[]));
  };
  const stop=()=>{cancelAnimationFrame(frame); frame=0;};
  function position(animate=false){
    const button=nav.querySelector('.ni[aria-current="page"]') ?? nav.querySelector('.ni.active');
    if(!button||!mobile.matches||!nav.clientWidth){
      stop();target=null;nav.removeAttribute('data-wheel-ready');return;
    }
    if(animate&&target===button)return;
    const base=nav.getBoundingClientRect(), box=button.getBoundingClientRect();
    const dest=box.left + box.width/2 - base.left;
    const roll=animate&&target&&nav.hasAttribute('data-wheel-ready')&&!reduced.matches&&Math.abs(dest-x)>.5;
    target=button;stop();
    if(!roll){draw(dest,angle%360);show(button);nav.setAttribute('data-wheel-ready','');return;}
    const startX=x,startAngle=angle%360,dist=dest-x;
    const radius=wheel.getBoundingClientRect().width/2||25;
    const duration=Math.min(490,280+Math.abs(dist)*.74);
    const started=performance.now();
    function tick(now){
      const t=Math.min(1,(now-started)/duration);
      const progress=1-Math.pow(1-t,3);
      draw(startX+dist*progress,startAngle+dist*progress/radius*180/Math.PI);
      if(progress>.67)show(button);
      if(t<1)frame=requestAnimationFrame(tick);
      else frame=0;
    }
    frame=requestAnimationFrame(tick);
  }
  document.addEventListener('wallet:render',()=>position(true));
  mobile.addEventListener('change',()=>position());
  reduced.addEventListener('change',()=>position());
  // A render may have already completed while this small module was loading.
  new ResizeObserver(()=>position()).observe(nav);
  position();
}
