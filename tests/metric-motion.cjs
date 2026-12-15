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
      if(this.hasAttribute('data-metric-motion'))window.metricEffects.push({id:this.id,value:this.textContent,shift:frames[0].transform});
      return animate.call(this,frames,opt);
    };
  });
  await p.route('**/firebase.js*',r=>r.fulfill({path:__dirname+'/firebase.mock.js',contentType:'text/javascript'}));
  await p.goto('http://127.0.0.1:4173/?ledger');
  await p.waitForSelector('#page-home.active');
  const settle=()=>p.waitForFunction(()=>!document.getElementById('hero-balance').getAnimations().length);
  await settle();
  const reset=()=>p.evaluate(()=>{window.metricEffects=[]});
  const effects=()=>p.evaluate(()=>window.metricEffects.filter(a=>a.id==='hero-balance'));
  const save=async(n,formatted)=>{
    await p.locator('#page-home .notebook-add').tap();
    await p.locator('#bn-amount').fill(String(n));
    await p.locator('#modal-balance-note .mbtn-save').tap();
    await p.waitForFunction(v=>document.getElementById('hero-balance').textContent===v,formatted);
    await p.waitForSelector('#modal-balance-note',{state:'hidden'});
  };
  await reset();
  await save(31870000,'31.870.000đ');
  assert.equal((await effects()).length,1,'an unchanged snapshot must not replay motion');
  assert.equal((await effects())[0].value,'31.870.000đ');
  assert.match((await effects())[0].shift,/translateY\(0\.38em/);
  const masking=await p.evaluate(()=>{
    const el=document.getElementById('hero-balance');
    toggleWalletVis(); return [el.textContent,el.getAnimations().length];
  });
  assert.deepEqual(masking,['••••••',0]);
  await p.locator('#wallet-eye').tap();
  assert.equal(await p.locator('#hero-balance').textContent(),'31.870.000đ');
  assert.equal((await effects()).length,1,'privacy reveal should not replay');
  await save(20480000,'20.480.000đ');
  assert.match((await effects()).at(-1).shift,/translateY\(-0\.38em/);
  await p.evaluate(()=>toggleMotion(false));
  await settle();await reset();
  await save(7360000,'7.360.000đ');
  assert.deepEqual(await effects(),[]);
  await p.evaluate(()=>toggleMotion(true));
  await p.emulateMedia({reducedMotion:'reduce'});
  await save(9500000,'9.500.000đ');
  assert.deepEqual(await effects(),[]);
  await p.screenshot({path:'artifacts/metric-motion-overview.png'});
  await p.locator('#nav-paid').tap();await p.screenshot({path:'artifacts/metric-motion-debt.png'});
  assert.deepEqual(errors,[]);
  console.log('PASS exact updated amount, directional slide, no duplicate animation, immediate masking, app and system reduced motion.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
