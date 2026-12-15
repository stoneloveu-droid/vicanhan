const assert=require('node:assert/strict');
const {chromium}=require('./browser.cjs');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try {
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/firebase.js*',route=>route.fulfill({path:__dirname+'/firebase.mock.js',contentType:'text/javascript'}));
  await page.goto(process.env.WHEEL_TEST_URL||'http://127.0.0.1:4173/');
  await page.waitForSelector('#bnav[data-wheel-ready] #nav-home[aria-current="page"]');
  const position=()=>page.evaluate(()=>{
   const nav=document.querySelector('#bnav'), wheel=nav.querySelector('.tab-wheel');
   const rect=wheel.getBoundingClientRect(), to=nav.querySelector('.ni[aria-current="page"]').getBoundingClientRect();
   return {x:rect.left+rect.width/2,y:rect.top,angle:parseFloat(wheel.style.getPropertyValue('--wheel-angle')),dest:to.left+to.width/2,shown:nav.querySelector('.tab-wheel__glyph svg')?.innerHTML,active:nav.querySelector('.ni[aria-current="page"] .ni-ico svg')?.innerHTML};
  });
  const snap=async()=>{
   await page.waitForFunction(()=>{
    const nav=document.querySelector('#bnav'),wheel=nav.querySelector('.tab-wheel').getBoundingClientRect(),active=nav.querySelector('.ni[aria-current="page"]').getBoundingClientRect();
    return Math.abs(wheel.x+wheel.width/2-active.x-active.width/2)<0.03;
   });
   const s=await position(); assert.equal(s.shown,s.active); return s;
  };
  const move=async (next,dir)=>{
   const first=await snap(), raw=await page.locator('#nav-'+next).boundingBox();
   const dest=raw.x+raw.width/2;
   await page.evaluate(()=>{
    window.samples=[];
    function sample(){
     const nav=document.querySelector('#bnav'),wheel=nav.querySelector('.tab-wheel');
     window.samples.push([parseFloat(wheel.style.getPropertyValue('--wheel-x')),parseFloat(wheel.style.getPropertyValue('--wheel-angle')),nav.querySelector('.tab-wheel__edge').getAttribute('d')]);
     if(window.samples.length<37)requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
   });
   await page.locator('#nav-'+next).tap();
   await page.waitForSelector('#page-'+next+'.active');
   await page.waitForFunction(()=>window.samples.length>=37);
   const frames=await page.evaluate(()=>window.samples);
   const count=new Set(frames.map(t=>Math.round(t[0]))).size;
   assert(count>6,JSON.stringify(frames));
   assert(new Set(frames.map(t=>t[2])).size>6,'rail must follow wheel during the roll');
   assert(frames.some(([x,a])=>Math.min(first.x,dest)+20<x && x<Math.max(first.x,dest)-20 && Math.sign(a-first.angle)===dir),JSON.stringify(frames));
   return snap();
  };
  await move('settings',1);
  await move('home',-1);
  await page.locator('#nav-txn').tap();
  await page.locator('#nav-paid').tap();
  await page.locator('#nav-report').tap();
  await page.waitForTimeout(520);
  assert.equal((await snap()).active,await page.locator('#nav-report .ni-ico svg').innerHTML());
  await page.evaluate(()=>switchPage('tool-interest'));
  assert.equal(await page.locator('#nav-report').getAttribute('aria-current'),'page');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('#nav-paid').tap();
  assert(Math.abs((await position()).x-(await position()).dest)<.1);
  await page.setViewportSize({width:320,height:667});
  await snap();
  for(const width of [320,390,430]){
   await page.setViewportSize({width,height:844});
   for(const name of ['home','paid','txn','report','settings']){
    await page.locator('#nav-'+name).tap();
    const s=await snap(); assert(s.x>=29 && s.x<=width-29,name+' wheel clipped');
    const clear=await page.locator('#bnav .tab-wheel').evaluate(el=>{
     const box=el.getBoundingClientRect();
     return box.top>=el.closest('nav').getBoundingClientRect().top && box.bottom<=document.querySelector('.ni[aria-current="page"] .ni-lbl').getBoundingClientRect().top;
    });
    assert(clear,name+' wheel must not cover its label or scroll content');
   }
  }
  await page.setViewportSize({width:390,height:844});
  await page.locator('#nav-txn').tap();await snap();
  assert.equal(await page.locator("#nav-txn .ni-ico").evaluate(e=>getComputedStyle(e).backgroundColor),"rgba(0, 0, 0, 0)");
  await page.evaluate(()=>setTheme("light"));
  await page.screenshot({path:'artifacts/nav-wheel-mobile.png'});
  await page.evaluate(()=>setTheme('dark'));
  await page.screenshot({path:'artifacts/nav-wheel-dark.png'});
  await page.locator('#nav-home').tap(); await snap();
  const band=await page.evaluate(()=>{
    const nav=document.querySelector('#bnav'),area=nav.getBoundingClientRect();
    const scroll=document.querySelector('.page.active .scroll').getBoundingClientRect();
    const node=document.elementFromPoint(area.right-26,area.top+9);
    return {overlap:scroll.bottom-area.top,overflows:nav.contains(node),fill:getComputedStyle(nav).backgroundColor};
  });
  assert(band.overlap>=23&&band.overlap<=25&&band.overflows===false&&band.fill==='rgba(0, 0, 0, 0)',JSON.stringify(band));
  await page.screenshot({path:'artifacts/nav-wheel-edge.png'});
  await page.setViewportSize({width:1150,height:850});
  await page.waitForSelector('#bnav .tab-wheel',{state:'hidden'});
  assert.equal(await page.locator('#nav-home').getAttribute('aria-current'),'page');
  assert.deepEqual(errors,[]);
  console.log('PASS 5 routing tabs, rolling both ways, rapid retarget, reduced motion, responsive centering, desktop.');
 } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exit(1);});
