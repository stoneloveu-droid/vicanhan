const assert=require('node:assert/strict');
const {chromium}=require('./browser.cjs');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  p.setDefaultTimeout(10000);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>{
    window.metricEffects=[];
    const animate=Element.prototype.animate;
    Element.prototype.animate=function(frames,opt){
      if(this.classList.contains('metric-clock-reel')){
        const amount=this.closest('[data-metric-motion]');
        window.metricEffects.push({id:amount.id,value:amount.textContent,part:this.parentNode.dataset.glyph,first:frames[0].transform});
      }
      return animate.call(this,frames,opt);
    };
  });
  await p.route('**/firebase.js*',r=>r.fulfill({path:__dirname+'/firebase.mock.js',contentType:'text/javascript'}));
  await p.goto('http://127.0.0.1:4173/?ledger');
  await p.waitForSelector('#page-home.active');
  const settle=()=>p.waitForFunction(()=>!document.querySelector('#hero-balance .metric-clock'));
  const reset=()=>p.evaluate(()=>{window.metricEffects=[]});
  const effects=()=>p.evaluate(()=>window.metricEffects.filter(a=>a.id==='hero-balance'));
  const save=async(n,formatted)=>{
    await p.locator('#page-home .notebook-add').tap();
    await p.locator('#bn-amount').fill(String(n));
    await p.locator('#modal-balance-note .mbtn-save').tap();
    await p.waitForFunction(v=>document.getElementById('hero-balance').textContent===v,formatted);
    await p.waitForSelector('#modal-balance-note',{state:'hidden'});
  };
  await settle();await reset();await save(31870000,'31.870.000đ');
  assert.deepEqual((await effects()).map(x=>x.part),[...'31870000']);
  assert((await effects()).every(x=>x.value==='31.870.000đ'));
  await settle();await reset();
  await p.locator('#nav-paid').tap();
  assert(await p.evaluate(()=>window.metricEffects.some(x=>x.id==='kpi-debt-total')));
  await p.locator('#nav-home').tap();
  assert.deepEqual((await effects()).map(x=>x.part),[...'31870000'],'same value must still roll when returning to a tab');
  const masking=await p.evaluate(()=>{
    const el=document.getElementById('hero-balance');
    toggleWalletVis(); return [el.textContent,!!el.querySelector('.metric-clock')];
  });
  assert.deepEqual(masking,['••••••',false]);
  await p.locator('#wallet-eye').tap();
  assert.equal(await p.locator('#hero-balance').textContent(),'31.870.000đ');
  assert.equal((await effects()).length,8,'privacy reveal must not replay');
  await reset();await save(20480000,'20.480.000đ');
  assert.match((await effects()).at(-1).first,/translateY\(-\d+%\)/);
  await p.evaluate(()=>toggleMotion(false));
  await settle();await reset();await save(7360000,'7.360.000đ');
  assert.deepEqual(await effects(),[]);
  await p.evaluate(()=>toggleMotion(true));
  await p.emulateMedia({reducedMotion:'reduce'});
  await save(9500000,'9.500.000đ');
  await p.locator('#nav-paid').tap();await p.locator('#nav-home').tap();
  assert.deepEqual(await effects(),[]);
  assert.deepEqual(errors,[]);
  console.log('PASS clock digit reels on updates and returning to tabs, exact money, instant mask, reduced motion.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
