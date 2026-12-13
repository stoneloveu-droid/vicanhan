// End-to-end using synthetic data only. No real Firebase, accounts or bank API.
const { chromium }=require('./browser.cjs');
const assert=require('node:assert/strict'), fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),origin='https://card-overdue.invalid';
const mock=fs.readFileSync(path.join(root,'tests/firebase.mock.js'),'utf8')+`
  data.walletBase=10_000_000;data.balanceNotes=[];data.income=[];data.expense=[];data.savings=[];
  data.txns={};data.ticks={};data.lastAutoMonth=month;
  data.debts=[{id:'card',name:'Thẻ mẫu',type:'td',limit:10_000_000,used:3_000_000,monthly:0,payDay:5,
    installment:{version:2,id:'p-overdue',createdDate:'2026-11-30',firstDate:'2026-12-05',day:5,months:2,
      principal:2_000_000,originalBalance:3_000_000,outsidePrincipal:1_000_000,monthlyPayment:1_100_000,
      totalFee:200_000,previousMonthly:0,previousDay:5,receipts:[]}}];
`;
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const p=await browser.newPage({viewport:{width:320,height:568},isMobile:true,hasTouch:true,locale:'vi-VN',
    timezoneId:'Asia/Ho_Chi_Minh',reducedMotion:'reduce',serviceWorkers:'block'});
  p.setDefaultTimeout(15000);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',route=>{
   const url=new URL(route.request().url());if(url.origin!==origin)return route.abort();
   const f=url.pathname.slice(1)||'index.html';
   if(f==='firebase.js')return route.fulfill({contentType:'text/javascript',body:mock});
   if(!/^[a-z0-9.-]+\.(css|html|js|png)$/.test(f)&&!/^bank-logos\/[A-Z]+\.png$/.test(f))return route.abort();
   return route.fulfill({path:path.join(root,f)});
  });
  const go=async day=>{
    await p.clock.setFixedTime(new Date(day+'T05:00:00Z'));
    await p.goto(origin+'/');
    await p.waitForFunction(()=>document.querySelector('#hero-reserved').textContent.endsWith('đ'));
  };
  const txt=s=>p.locator(s).textContent();
  const tap=s=>p.locator(s).first().tap();
  const ledger=()=>p.evaluate(()=>window.__previewData());
  await go('2027-01-02');
  assert.equal(await txt('#hero-reserved'),'1.100.000đ');
  if(process.env.EXPECT_OLD){
    assert(!await p.isVisible('#remaining-items button[data-carryover]'));
    await go('2027-02-01');
    assert.equal(await txt('#hero-reserved'),'0đ');
    assert.match(await txt('#hero-breakdown'),/Đã trả đủ/);
    await tap('#nav-paid');
    assert.match(await txt('#card-plan-links button'),/1\.100\.000đ.*05\/12\/2026/);
    console.log('REPRO: Jan skips one December unpaid installment; Feb reports zero and passes all-scheduled-paid despite two unpaid installments.');
    assert.deepEqual(errors,[]);return;
  }
  assert.match(await txt('#remaining-items button[data-carryover]'),/1 kỳ.*1\.100\.000đ/);
  assert.match(await txt('#wallet-status'),/Chưa gồm trả góp quá hạn/);
  await tap('#wallet-eye');
  assert(!/1\.100\.000/.test(await txt('#remaining-items button[data-carryover]')));
  await tap('#wallet-eye');
  await go('2027-02-01');
  assert.equal(await txt('#hero-reserved'),'0đ');
  assert.equal(await p.locator('#hero-breakdown').count(),0);
  assert.doesNotMatch(await txt('#remaining-items'),/Đã thanh toán|Đã trả đủ/);
  assert.match(await txt('#remaining-items button[data-carryover]'),/2 kỳ.*2\.200\.000đ/);
  assert.match(await txt('#remaining-items'),/2\.200\.000đ/);
  assert.deepEqual((await ledger()).txns,{});
  await go('2027-01-02');
  await tap('#preview-expense-toggle');await tap('#remaining-items button[data-carryover]');
  await p.waitForSelector('#page-paid.active');
  await tap('#card-plan-links button');
  await tap('#ddetail-content .card-plan-entry');
  assert.match(await txt('#cm-record'),/kỳ 1/);
  await tap('#cm-record');await tap('#cm-accept');
  await p.waitForSelector('#modal-card-plan',{state:'hidden'});
  if(await p.isVisible('#modal-debt-detail'))await tap('#modal-debt-detail .mbtn-cancel');
  await tap('#nav-home');
  assert.equal(await p.locator('#remaining-items button[data-carryover]').count(),0);
  assert.equal(await txt('#hero-reserved'),'1.100.000đ');
  await tap('#nav-txn');assert.equal(await txt('#txn-kpi-out'),'1.100.000đ');
  const d=await ledger();
  assert.equal(d.debts[0].used,2_000_000);
  assert.equal(d.debts[0].installment.outsidePrincipal,1_000_000);
  assert.deepEqual(Object.keys(d.txns),['2027-01']);assert.equal(d.txns['2027-01'].length,1);
  assert.equal(d.txns['2027-01'][0].amount,1_100_000);
  assert.deepEqual(d.ticks,{});assert.deepEqual(errors,[]);
  console.log('PASS separate overdue + current totals, mask, two missed terms, no cash writes by viewing, late receipt recorded once in January, remainder unchanged.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
