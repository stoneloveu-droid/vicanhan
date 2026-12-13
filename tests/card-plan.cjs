// Offline only. All interactions use the actual wallet UI; Firestore is mocked.
const {chromium}=require('./browser.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),origin='https://card-plan.invalid';
const mock=fs.readFileSync(path.join(root,'tests/firebase.mock.js'),'utf8')
  .replace('let pending;const result','window.race?.();let pending;const result')
  .replace('if(pending)data=pending;', 'if(pending){window.writes++;data=pending;}')+
  `
  window.writes=0;
  data.walletBase=0;data.income=[];data.expense=[];data.savings=[];data.loanBook=[];
  data.balanceNotes=[{id:'wallet',accountId:'main',name:'Số dư',date:'2027-01-01',amount:20000000}];
  data.debts=[{id:'card',name:'VIB',type:'td',used:12000001,limit:20000000,monthly:250000,payDay:25}];
  data.txns={'2026-12':[{id:'old',type:'out',date:'2026-12-25',name:'Đã trả',accountId:'main',debtId:'card',amount:250000}]};
  data.ticks={'2026-12':{card:{txnId:'old',date:'2026-12-25',amount:250000}}};
  data.automation={enabled:true,fromMonth:'2027-01',debtHistoryVersion:2,lastRun:'2027-01-13',skips:{}};
  window.peer=(s,notify=true)=>{data=clone(s);if(notify)listener?.(snapshot());};
  `;
(async()=>{
 const browser=await chromium.launch({headless:true});
 let p;
 try{
  p=await browser.newPage({viewport:{width:430,height:932},isMobile:true,hasTouch:true,locale:'vi-VN',
    timezoneId:'Asia/Ho_Chi_Minh',reducedMotion:'reduce',serviceWorkers:'block'});
  const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  p.setDefaultTimeout(9000);
  const clock=iso=>p.clock.setFixedTime(new Date(iso+'T05:00:00Z'));
  await clock('2027-01-13');
  await p.route('**/*',route=>{
   const url=new URL(route.request().url());if(url.origin!==origin)return route.abort();
   const file=url.pathname.slice(1)||'index.html';
   if(file==='firebase.js')return route.fulfill({contentType:'text/javascript',body:mock});
   if(!/^[a-z0-9.-]+\.(css|html|js|png)$/.test(file)&&!/^bank-logos\/[A-Z]+\.png$/.test(file))return route.abort();
   return route.fulfill({path:path.join(root,file)});
  });
  const tap=selector=>p.locator(selector).first().tap();
  const text=selector=>p.locator(selector).first().textContent();
  const snap=async id=>{if(process.env.CARD_SNAP)await p.screenshot({path:process.env.CARD_SNAP+id+'.png'});};
  const ledger=()=>p.evaluate(()=>window.__previewData());
  const edit=()=>tap('#list-td .s-info');
  const manage=async()=>{await tap('#nav-settings');await tap('.management-link');await edit();};
  const entry='#md-card-plan button',detail='#ddetail-content .card-plan-entry';
  const closeEdit=()=>tap('#modal-debt .mbtn-cancel');
  const closeDetail=()=>tap('#modal-debt-detail .mbtn-cancel');
  const noOverflow=async(sel='#modal-card-plan .msheet')=>assert(await p.locator(sel).evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  const waitSave=async()=>{await p.waitForSelector('#modal-card-plan',{state:'hidden'});await p.waitForFunction(()=>!document.body.classList.contains('saving'));};
  const fill=async()=>{
    await tap('#cm-terms [data-months="3"]');
    await p.fill('#cm-first','2027-01-31');
    await p.fill('#cm-total','200002');
  };
  await p.goto(origin+'/');
  await p.waitForFunction(()=>document.querySelector('#hero-balance').textContent.includes('20.000.000'));
  const initial=await ledger();
  await manage();
  await noOverflow('#modal-debt .msheet');
  assert.equal((await text(entry)).trim(),'Chuyển thành trả góp');
  await snap('edit');
  await p.fill('#md-used','9000000');await tap(entry);
  assert(await p.isVisible('#modal-debt'));assert(!await p.isVisible('#modal-card-plan'));
  assert.match(await text('#toast'),/lưu thay đổi/);assert.equal(await p.inputValue('#md-used'),'9.000.000');
  await closeEdit();await edit();await tap(entry);
  assert.equal(await text('#cm-balance'),'12.000.001đ');
  assert.equal(await p.inputValue('#cm-total'),'');assert.equal(await p.inputValue('#cm-first'),'');
  assert(!await p.isVisible('#cm-review'));
  await p.fill('#cm-custom','61');await p.fill('#cm-first','2027-01-31');await p.fill('#cm-total','0');
  assert(!await p.isVisible('#cm-review'));
  await p.fill('#cm-custom','17');assert(await p.isVisible('#cm-review'));
  await p.fill('#cm-total','5k');assert(!await p.isVisible('#cm-review'));
  await fill();assert.equal(await text('#cm-payment'),'4.066.667đ');
  await noOverflow();await snap('terms');await tap('#cm-review');
  const rows=await p.locator('#cm-rows li').allTextContents();
  assert.equal(rows.length,3);assert.match(rows[1],/28\/02\/2027/);assert.match(rows[2],/31\/03\/2027/);
  assert.match(rows.at(-1),/4.066.669đ/);assert.match(rows.at(-1),/Còn 0đ/);
  assert.deepEqual(await ledger(),initial);await noOverflow();await snap('preview');
  await p.evaluate(()=>{window.race=()=>{window.race=null;const s=window.__previewData();s.debts[0].used=11000000;window.peer(s,false);};});
  await tap('#cm-confirm');await p.waitForFunction(()=>document.querySelector('#cm-error').textContent.includes('thay đổi'));
  assert.equal((await ledger()).debts[0].used,11000000);assert(!(await ledger()).debts[0].installment);
  assert.equal(await p.evaluate(()=>window.writes),0);
  console.log('PASS saved-card edit flow, unsaved draft retained, 31/28/31, validation, concurrent principal change rejected');
  await tap('#cm-close');await p.evaluate(s=>window.peer(s),initial);await edit();await tap(entry);
  await fill();await tap('#cm-review');await tap('#cm-confirm');await waitSave();
  const converted=await ledger(),card=converted.debts[0];
  assert.equal(card.monthly,0);assert.equal(card.installment.principal,12000001);
  assert.deepEqual(converted.txns['2026-12'],initial.txns['2026-12']);
  assert.deepEqual(converted.ticks['2026-12'],initial.ticks['2026-12']);
  assert.equal(Object.values(converted.txns).flat().length,1);
  assert.equal(await p.evaluate(()=>window.writes),1);
  assert.equal(await text(entry),'Xem lịch trả góp');
  for(const id of ['md-used','md-monthly-td','md-payday'])assert(await p.locator('#'+id).evaluate(el=>el.readOnly));
  await p.fill('#md-note-td','Ghi chú mới');
  await tap('#modal-debt .mbtn-save');await p.waitForSelector('#modal-debt',{state:'hidden'});
  assert.deepEqual((await ledger()).debts[0].installment,card.installment);assert.equal((await ledger()).debts[0].monthly,0);
  await tap('#nav-home');assert.equal(await text('#hero-balance'),'20.000.000đ');assert.equal(await text('#hero-reserved'),'4.066.667đ');
  await tap('#nav-paid');await snap('debt');
  const dueCheck=async(day,amount,term)=>{
    assert.equal(await text('#dc-card .d-amt'),amount);
    if(term)assert.match(await text('#dc-card .d-sub'),new RegExp('Kỳ '+term+'/3'));
    assert.equal(await p.locator('#wa-calendar [aria-pressed=true]').getAttribute('data-day'),day);
    assert.match(await text('.wa-day-list'),new RegExp(amount));
    await tap('#dc-card .dcard-top');const content=await text('#ddetail-content');
    assert(content.includes('Ngày TT: '+day)&&content.includes(amount));
    if(term===2){
      await tap(detail);assert.match(await text('#cm-kicker'),/28\/02\/2027/);
      assert(!await p.isVisible('#cm-record'));await tap('#cm-back');
    }
    await closeDetail();
  };
  await dueCheck('31','4.066.667đ',1);
  await p.evaluate(()=>shiftMonth(1));await dueCheck('28','4.066.667đ',2);
  await p.evaluate(()=>shiftMonth(1));await dueCheck('31','4.066.669đ',3);
  await p.evaluate(()=>shiftMonth(1));assert.equal(await p.locator('#dc-card').count(),0);
  assert.equal(await text('#ps-total-debt'),'0đ');
  await p.evaluate(()=>shiftMonth(-4));await dueCheck('25','250.000đ',null);
  await tap('#dc-card .dcard-top');await tap(detail);
  assert(!await p.isVisible('#cm-record'));assert(!await p.isVisible('#cm-cancel-plan'));await tap('#cm-close');
  console.log('PASS historical mark preserved, one amount per selected month across budget, debt card, details and calendar');
  await p.evaluate(()=>shiftMonth(1));await tap('#dc-card .dcard-top');await tap(detail);
  assert(!await p.isVisible('#cm-record'));await tap('#cm-cancel-plan');await tap('#cm-accept');await waitSave();
  assert.equal((await ledger()).debts[0].monthly,250000);assert(!(await ledger()).debts[0].installment);
  await closeDetail();await p.evaluate(s=>window.peer(s),converted);
  await clock('2027-01-31');
  await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await p.waitForFunction(()=>window.__previewData().automation.lastRun==='2027-01-31');
  assert.equal(Object.values((await ledger()).txns).flat().length,1);
  await tap('#cb-card');await tap(detail);await tap('#cm-record');
  assert.equal(Object.values((await ledger()).txns).flat().length,1);
  await tap('#cm-accept');await waitSave();
  const recorded=await ledger();
  assert.equal(recorded.debts[0].used,8000001);assert.equal(recorded.debts[0].installment.receipts.length,1);
  assert.equal(recorded.txns['2027-01'].length,1);assert.equal(recorded.txns['2027-01'][0].amount,4066667);
  await closeDetail();await tap('#nav-home');assert.equal(await text('#hero-balance'),'15.933.333đ');assert.equal(await text('#hero-reserved'),'0đ');
  await tap('#nav-paid');await tap('#dc-card .dcard-top');await tap(detail);
  assert(!await p.isVisible('#cm-record'));
  await p.setViewportSize({width:320,height:640});await p.evaluate(()=>setTheme('light'));await noOverflow();await snap('light');
  await tap('#cm-undo');await tap('#cm-accept');await waitSave();
  const reversed=await ledger();
  assert.equal(reversed.debts[0].used,12000001);assert.equal(reversed.txns['2027-01'].length,0);
  assert.deepEqual(reversed.txns['2026-12'],initial.txns['2026-12']);
  await closeDetail();await tap('#nav-home');assert.equal(await text('#hero-balance'),'20.000.000đ');
  assert.deepEqual(errors,[]);
  console.log('PASS unposted cancellation, scheduler refresh, manual receipt, duplicate prevention, undo, 320/430 px light/dark');
 }catch(e){
   if(p&&process.env.CARD_SNAP)await p.screenshot({path:process.env.CARD_SNAP+'failure.png'});
   throw e;
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
