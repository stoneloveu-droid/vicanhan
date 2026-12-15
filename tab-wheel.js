// Uses the existing route/ARIA state; never handles taps or alters the ledger.
const nav=document.getElementById('bnav');
const wheel=nav?.querySelector('.tab-wheel');
const rail=nav?.querySelector('.tab-wheel__rail');
if(wheel&&rail){
  const glyph=wheel.querySelector('.tab-wheel__glyph');
  const surface=rail.querySelector('.tab-wheel__surface'),edge=rail.querySelector('.tab-wheel__edge');
  const mobile=matchMedia('(max-width: 1023px)');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let target=null,shown=null,x=0,angle=0,frame=0;
  let width=0,height=0,radius=0,centerY=0;
  const point=(px,py)=>px.toFixed(2)+' '+py.toFixed(2);
  function shape(left){
    const r=radius+4.5,top=centerY-8.5;
    // The bezier shoulders are horizontal at the rail and tangent to the arc.
    const dx=.90*r,dy=Math.sqrt(r*r-dx*dx),joinY=centerY+dy;
    const L=left-dx,R=left+dx;
    const spanL=Math.min(r+17,left-1.5),spanR=Math.min(r+17,width-left-1.5);
    const a=left-spanL,b=left+spanR;
    const legL=Math.min(9,(L-a)*.6),legR=Math.min(9,(b-R)*.6);
    const roundL=Math.min(14,a*.75),roundR=Math.min(14,(width-b)*.75);
    const d='M '+point(.5,roundL+top)+' Q '+point(.5,top)+' '+point(roundL+.5,top)
      +' H '+a.toFixed(2)+' C '+point(a+(L-a)*.48,top)+' '+point(L-legL,joinY-legL*dx/dy)+' '+point(L,joinY)
      +' A '+point(r,r)+' 0 0 0 '+point(R,joinY)
      +' C '+point(R+legR,joinY-legR*dx/dy)+' '+point(b-(b-R)*.48,top)+' '+point(b,top)
      +' H '+(width-roundR-.5).toFixed(2)+' Q '+point(width-.5,top)+' '+point(width-.5,roundR+top);
    edge.setAttribute('d',d);
    surface.setAttribute('d',d+' L '+point(width,height)+' H 0 Z');
  }
  const draw=(left,rotation)=>{
    x=left;angle=rotation;
    wheel.style.setProperty('--wheel-x',left+'px');
    wheel.style.setProperty('--wheel-angle',rotation+'deg');
    shape(left);
  };
  const show=button=>{
    if(shown===button)return;
    shown=button;
    const icon=button.querySelector('.ni-ico svg');
    glyph.replaceChildren(...(icon?[icon.cloneNode(true)]:[]));
  };
  const stop=()=>{cancelAnimationFrame(frame);frame=0;};
  function position(animate=false){
    const button=nav.querySelector('.ni[aria-current="page"]') ?? nav.querySelector('.ni.active');
    if(!button||!mobile.matches||!nav.clientWidth){
      stop();target=null;nav.removeAttribute('data-wheel-ready');return;
    }
    if(animate&&target===button)return;
    const wasReady=nav.hasAttribute('data-wheel-ready');
    nav.setAttribute('data-wheel-ready','');
    const base=nav.getBoundingClientRect(), box=button.getBoundingClientRect();
    width=base.width;height=base.height;
    radius=wheel.getBoundingClientRect().width/2;
    centerY=parseFloat(getComputedStyle(wheel).top)||9;
    const dest=box.left+box.width/2-base.left;
    const roll=animate&&target&&wasReady&&!reduced.matches&&document.documentElement.dataset.motion!=='off'&&Math.abs(dest-x)>.5;
    target=button;stop();
    if(!roll){draw(dest,angle%360);show(button);return;}
    const startX=x,startAngle=angle%360,dist=dest-x;
    const duration=Math.min(500,274+Math.abs(dist)*.73);
    const started=performance.now();
    function tick(now){
      const t=Math.min(1,(now-started)/duration);
      // Continuous roll with a pronounced brake near the destination, no bounce.
      const progress=t+t*t-t*t*t;
      draw(startX+dist*progress,startAngle+dist*progress/radius*180/Math.PI);
      if(progress>=.56)show(button);
      if(t<1)frame=requestAnimationFrame(tick);
      else frame=0;
    }
    frame=requestAnimationFrame(tick);
  }
  document.addEventListener('wallet:render',()=>position(true));
  mobile.addEventListener('change',()=>position());
  reduced.addEventListener('change',()=>position());
  new MutationObserver(()=>{if(document.documentElement.dataset.motion==='off')position();}).observe(document.documentElement,{attributes:true,attributeFilter:['data-motion']});
  new ResizeObserver(()=>position()).observe(nav);
  position();
}
