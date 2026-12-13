const { chromium }=require('./browser.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),origin='https://theme-debt-calendar.invalid';
const fixture=fs.readFileSync(path.join(root,'tests/firebase.mock.js'),'utf8')+`
Object.assign(data.debts[0],{name:'Thẻ OCB',bankCode:'OCB',payDay:19});
Object.assign(data.debts[1],{name:'Vay Shinhan',bankCode:'SHINHAN',payDay:9});
data.debts.push({id:'sample-vib',name:'Thẻ VIB',type:'td',bankCode:'VIB',used:4000000,limit:15000000,monthly:300000,payDay:9});
data.debts.push({id:'sample-bidv',name:'Vay BIDV',type:'tc',bankCode:'BIDV',principal:52000000,rate:12,totalTerm:24,curTerm:3,method:'fixed_principal',rateConverted:true,payDay:30});
`;
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--disable-gpu']});
 try{
  const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'vi-VN',timezoneId:'Asia/Ho_Chi_Minh',reducedMotion:'reduce',serviceWorkers:'block'});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(10000);
  await p.clock.setFixedTime(new Date('2026-12-13T05:00:00Z'));
  await p.route('**/*',route=>{
   const u=new URL(route.request().url()),f=u.pathname.slice(1)||'index.html';
   if(u.origin!==origin)return route.abort();
   if(f==='firebase.js')return route.fulfill({contentType:'text/javascript',body:fixture});
   if(!/^[a-z0-9.-]+\.(css|js|html|png)$/.test(f)&&!/^bank-logos\/[A-Z]+\.png$/.test(f))return route.abort();
   return route.fulfill({path:path.join(root,f)});
  });
  await p.goto(origin+'/');await p.waitForSelector('#page-home.active');
  const tap=s=>p.locator(s).first().tap(),ids=s=>p.locator(s).evaluateAll(a=>a.map(e=>e.dataset.debtId));
  const balance=()=>p.locator('#hero-balance').textContent();
  const shots=process.env.SHOTS;
  const shot=async name=>{if(shots)await p.screenshot({path:path.join(shots,name+'.png')});};
  assert.equal(await balance(),'30.000.000đ');
  for(const theme of ['light','dark']){
   await p.evaluate(t=>setTheme(t),theme);
   const colors=new Set(),art=new Set(),controls=new Set();
   for(const accent of ['green','blue','lime','orange','purple']){
    await p.evaluate(()=>switchPage('settings'));
    await tap('[onclick="openThemeSheet()"]');
    await tap('#tp-'+accent);
    assert.equal(await p.getAttribute('#tp-'+accent,'aria-pressed'),'true');
    await p.evaluate(()=>switchPage('home'));
    const expected=await p.evaluate(accent=>{
     const swatch=getComputedStyle(document.querySelector('#tp-'+accent+' .tp-sw')).backgroundColor;
     const probe=document.createElement('div');probe.style.color='var(--accent)';document.body.append(probe);
     const text=getComputedStyle(probe).color;probe.remove();
     return [swatch,text,getComputedStyle(document.querySelector('.wallet-consolidated')).backgroundImage,getComputedStyle(document.querySelector('.wallet-stage')).filter,getComputedStyle(document.querySelector('#credit-view [aria-pressed=true]')).backgroundColor];
    },accent);
    assert.equal(expected[0],expected[1]);colors.add(expected[2]);art.add(expected[3]);controls.add(expected[4]);
   }
   assert.equal(colors.size,5);assert.equal(art.size,5);assert.equal(controls.size,5);
  }
  await p.reload();await p.waitForSelector('#page-home.active');assert.equal(await p.getAttribute('html','data-accent'),'purple');
  assert.equal(await balance(),'30.000.000đ');
  await shot('vi-tim');
  const assertCorners=async s=>{
   const corners=await p.locator(s).evaluateAll(els=>els.map(el=>{
    const c=getComputedStyle(el);return [c.borderTopLeftRadius,c.borderBottomLeftRadius,c.borderBottomRightRadius];
   }));
   assert(corners.length>=2);
   assert(corners.slice(0,-1).every(a=>a.every(n=>n!=='0px')));
   assert.deepEqual(corners.at(-1).slice(1),['0px','0px']);assert.notEqual(corners.at(-1)[0],'0px');
  };
  await assertCorners('#wa-rail .wa-plastic');await assertCorners('#wa-loans .wa-plastic');
  await tap('#nav-paid');
  assert.deepEqual(await ids('#card-list .debt-stack-row'),['sample-vib','demo-loan','demo-card','sample-bidv']);
  await assertCorners('#card-list .debt-stack-row');
  await tap('#wa-calendar [data-step="-1"]');
  if(!await p.locator('#wa-calendar [data-day="9"]').count())await tap('#wa-calendar [data-step="-1"]');
  await tap('#wa-calendar [data-day="9"]');
  assert.deepEqual(await ids('.wa-day-list .debt-stack-row'),['sample-vib','demo-loan']);
  await assertCorners('.wa-day-list .debt-stack-row');
  assert.equal(await p.locator('#calendar-dc-demo-loan').innerText(),await p.locator('#dc-demo-loan').innerText());
  await tap('#calendar-dc-demo-loan .debt-row-open');
  assert.equal(await p.locator('#modal-debt-detail.open .wa-mark').getAttribute('aria-label'),'Shinhan Bank');
  await tap('#modal-debt-detail .mbtn-cancel');
  await p.locator('#wa-calendar').evaluate(e=>e.scrollIntoView({block:'start'}));await shot('vi-lich-no');
  await tap('#calendar-cb-sample-vib');
  await p.waitForFunction(()=>document.querySelector('#cb-sample-vib').getAttribute('aria-pressed')==='true');
  assert.equal(await p.getAttribute('#calendar-cb-sample-vib','aria-pressed'),'true');
  assert.equal(await p.evaluate(()=>window.__previewData().txns['2026-12'].filter(t=>t.debtId==='sample-vib').length),1);
  assert.deepEqual(await ids('#card-list .debt-stack-row'),['demo-loan','demo-card','sample-bidv','sample-vib']);
  await tap('[onclick="switchPage(\'tool-schedule\')"]');
  assert.equal(await p.getAttribute('#schedule-cb-sample-vib','aria-pressed'),'true');
  assert.deepEqual(await ids('#schedule-list .debt-stack-row'),['demo-loan','demo-card','sample-bidv','sample-vib']);
  await tap('#schedule-cb-sample-vib');
  await p.waitForFunction(()=>document.querySelector('#schedule-cb-sample-vib').getAttribute('aria-pressed')==='false');
  assert.equal(await p.evaluate(()=>window.__previewData().txns['2026-12'].filter(t=>t.debtId==='sample-vib').length),0);
  await tap('#nav-paid');
  assert.equal(await p.getAttribute('#calendar-cb-sample-vib','aria-pressed'),'false');
  assert.equal(await p.getAttribute('#cb-sample-vib','aria-pressed'),'false');
  assert.deepEqual(await p.locator('body [id]').evaluateAll(a=>a.map(e=>e.id).filter((v,i,arr)=>arr.indexOf(v)!==i)),[]);
  for(const width of [320,390,430,1440]){
   await p.setViewportSize({width,height:844});
   for(const tab of ['home','paid','tool-schedule']){
    await p.evaluate(t=>switchPage(t),tab);
    const bad=await p.locator('.page.active .wa-day-list,.page.active .cards-wrap,.page.active .debt-stack-row').evaluateAll(a=>a.filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.id||e.className));
    assert.deepEqual(bad,[],tab+' '+width);
   }
  }
  assert.deepEqual(errors,[]);
  console.log('PASS 5 theme accents × light/dark, bottom corners, mixed due order, shared days/month rows, exactly one payment/undo, and narrow layouts');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
