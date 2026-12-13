// End-to-end acceptance for restoring the original scan-first flows. Mock data only.
const { chromium } = require('./browser.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),origin='https://vi-restore.invalid';
const fixture=fs.readFileSync(path.join(root,'tests/firebase.mock.js'),'utf8')+`
Object.assign(data.debts[0],{name:'Thẻ mẫu OCB',bankCode:'OCB',used:8_000_000,limit:20_000_000,monthly:240_000,rollover:{amount:8_000_000,fee:240_000}});
Object.assign(data.debts[1],{name:'Vay mẫu Shinhan',bankCode:'SHINHAN'});
data.debts.push({id:'extra-card',name:'Thẻ mẫu VIB',type:'td',bankCode:'VIB',used:4_000_000,limit:15_000_000,monthly:300_000,payDay:18});
data.balanceNotes=[{id:'verified-nov',accountId:'main',name:'Số dư',kind:'other',amount:24_000_000,date:'2026-11-30',includedTxnIds:[]},{id:'verified-dec',accountId:'main',name:'Số dư',kind:'other',amount:30_000_000,date:'2026-12-12',includedTxnIds:[]}];
data.expense.push({id:'electric',name:'Điện nước',amount:400_000},{id:'wifi',name:'Internet',amount:250_000});
`;
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--disable-gpu']});
 try{
  const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce',
   locale:'vi-VN',timezoneId:'Asia/Ho_Chi_Minh',deviceScaleFactor:1.4,serviceWorkers:'block'});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(15000);
  await p.clock.setFixedTime(new Date('2026-12-13T05:00:00Z'));
  await p.route('**/*',route=>{
   const u=new URL(route.request().url()),f=u.pathname.slice(1)||'index.html';
   if(u.origin!==origin)return route.abort();
   if(f==='firebase.js')return route.fulfill({contentType:'text/javascript',body:fixture});
   if(!/^[a-z0-9.-]+\.(css|js|html|png)$/.test(f)&&!/^bank-logos\/[A-Z]+\.png$/.test(f))return route.abort();
   return route.fulfill({path:path.join(root,f)});
  });
  await p.goto(origin+'/');await p.waitForSelector('#page-home.active');
  const tap=s=>p.locator(s).first().tap(), txt=s=>p.locator(s).first().innerText(), ledger=()=>p.evaluate(()=>window.__previewData());
  const shot=async(name,sel)=>{if(process.env.SHOTS) {if(sel)await p.locator(sel).evaluate(e=>e.scrollIntoView({block:'start'}));await p.screenshot({path:path.join(process.env.SHOTS,name+'.png')});}};
  const base=await ledger();
  assert.equal(await p.locator('#page-home .quick-actions button').count(),0);
  assert.equal(await p.locator('.wallet-consolidated #hero-balance, .wallet-consolidated #hero-reserved, .wallet-consolidated #kpi-wallet, .wallet-consolidated #wallet-net-booked').count(),4);
  assert.equal(await p.locator('#wa-bills,.preview-holdings,#home-in-label').count(),0);
  assert(!await p.locator('#remaining-items').isVisible());
  await tap('#preview-expense-toggle');assert(await p.locator('#remaining-items').isVisible());assert.match(await txt('#remaining-items'),/Thẻ mẫu OCB/);assert.match(await txt('#remaining-items'),/Tiền nhà/);
  assert.equal(await p.locator('#remaining-items button:visible').count(),6);
  for(const [i,brand] of ['OCB','VIB'].entries()){
   assert.equal(await p.locator('#wa-rail .wa-plastic').nth(i).getAttribute('data-brand'),brand);
   assert(await p.locator('#wa-rail .wa-plastic').nth(i).isVisible());
  }
  const stack=await p.locator('#wa-rail .wa-plastic').evaluateAll(([a,b])=>b.getBoundingClientRect().top<a.getBoundingClientRect().bottom);
  assert(stack,'cards must overlap as a stack');
  await tap('#preview-expense-toggle');
  assert(!(await p.locator('#remaining-items').isVisible()));
  assert.match(await txt('#wa-loans'),/Vay mẫu Shinhan.*45\.000\.000đ/s);
  assert.equal(await txt('#hero-balance'),'30.000.000đ');
  await p.evaluate(()=>shiftMonth(-1));assert.equal(await txt('#hero-balance'),'24.000.000đ');assert.equal(await txt('#hero-balance-label'),'Số dư cuối tháng');
  await p.evaluate(()=>shiftMonth(2));assert.equal(await txt('#hero-balance'),'30.000.000đ');assert.equal(await txt('#hero-balance-label'),'Số dư hiện tại');
  await p.evaluate(()=>returnToThisMonth());
  await shot('01-tong-quan');
  await tap('[data-credit-view="available"]');assert.match(await txt('#wa-rail'),/12\.000\.000đ/);
  assert.match(await txt('#wa-card-total'),/23\.000\.000đ/);
  await tap('#wallet-eye');assert(!/\d[\d.]*đ(?!\p{L})/iu.test(await txt('#wa-rail')+await txt('#wa-loans')));
  await tap('#wallet-eye');assert.equal(await p.getAttribute('[data-credit-view="available"]','aria-pressed'),'true');
  await tap('[data-credit-view="debt"]');
  await shot('02-xep-the','[aria-labelledby=wallet-holdings-title]');
  await tap('#wallet-eye');assert((await p.locator('#remaining-items .remaining-row strong,#wa-rail .wallet-stack-head > strong').allTextContents()).every(v=>v==='••••••'));
  await tap('#wallet-eye');
  // Receipt and undo use the existing workflow; opening the debt popover must not be necessary.
  await tap('#nav-paid');
  assert.equal(await p.locator('#debt-scroll > :first-child').getAttribute('aria-labelledby'),'debt-progress-title');
  assert(await p.locator('#prog-pct').isVisible());assert.equal(await p.locator('details.preview-debt-progress').count(),0);
  assert.match(await txt('#dc-demo-card .debt-visible-outstanding'),/8\.000\.000đ/);
  assert.match(await txt('#dc-demo-loan .debt-visible-outstanding'),/45\.000\.000đ/);
  assert.equal(await p.locator('#card-list .debt-glance').count(),0);
  await tap('#dc-demo-card .debt-row-open');assert.match(await txt('#ddetail-content'),/Hạn mức.*20\.000\.000đ/s);
  assert.equal(await p.locator('.debt-wallet-face').evaluate(e=>getComputedStyle(e).animationName),'none');
  await tap('#modal-debt-detail .mbtn-cancel');
  await p.emulateMedia({reducedMotion:'no-preference'});
  await tap('#dc-demo-loan .debt-row-open');assert.match(await txt('#ddetail-content'),/Lãi tháng này.*Trả gốc/s);
  assert.equal(await p.locator('.debt-wallet-face').evaluate(e=>getComputedStyle(e).animationName),'wallet-card-lift');
  await shot('05-the-no-mo');
  await tap('#modal-debt-detail .mbtn-cancel');await p.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await p.getAttribute('#cb-demo-card','aria-pressed'),'false');
  await shot('03-no-tien-do');await shot('04-no-chi-tiet','#dc-demo-card');
  await tap('#cb-demo-card');await p.waitForFunction(()=>!!window.__previewData().ticks['2026-12']?.['demo-card']);
  assert.equal(await p.getAttribute('#cb-demo-card','aria-pressed'),'true');
  assert.equal((await ledger()).txns['2026-12'].filter(t=>t.debtId==='demo-card').length,1);
  await tap('#cb-demo-card');await p.waitForFunction(()=>!window.__previewData().ticks['2026-12']?.['demo-card']);
  assert.equal(await p.getAttribute('#cb-demo-card','aria-pressed'),'false');
  assert.equal((await ledger()).txns['2026-12'].filter(t=>t.debtId==='demo-card').length,0);
  const financialDebt=({paymentAccountId,...rest})=>rest;
  assert.deepEqual((await ledger()).debts.map(financialDebt),base.debts.map(financialDebt));
  await tap('#nav-txn');assert(await p.locator('.txn-act.in').isVisible());
  for(const theme of ['light','dark'])for(const width of [320,390,430,1440]){
   await p.setViewportSize({width,height:width===320?568:844});
   const bad=await p.evaluate(t=>{setTheme(t);return ['home','paid'].flatMap(tab=>{
     switchPage(tab);return [...document.querySelectorAll('.page.active>.scroll,.page.active .dcard,.page.active .debt-glance,.page.active .wallet-stack-head')].filter(r=>r.scrollWidth>r.clientWidth+1).map(r=>r.className)
   });},theme);
   assert.deepEqual(bad,[],theme+' '+width);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS unified wallet balance, credit views, loan stack, compact debt rows, 3D/reduced motion, one tick/undo, 320–1440 light/dark.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
