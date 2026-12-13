const {chromium}=require('./browser.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const origin='https://wallet-demo.invalid';
const files=new Set(['index.html','style.css','aurora.css','icon.png','app.js','render.js','data-schema.js','finance.js','backup.js','calc.js','schedule.js','ui-utils.js','experience.js','notebook-ui.js','wallet-ui.css','wallet-ui.0028ca67be34.css','wallet-ui.js','bank-catalog.js','card-math.js','card-plan.js','card-plan.css','firebase.js','wallet-layout.css','wallet-layout.js','entry-icons.js','wallet-scene.js','chart.umd.js']);
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:430,height:932},isMobile:true,hasTouch:true,reducedMotion:'reduce',timezoneId:'Asia/Ho_Chi_Minh',locale:'vi-VN',serviceWorkers:'block'});
  page.setDefaultTimeout(15000);
  const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  // Always intercept the Firebase module, never read a real session or access the network.
  await page.route('**/*',route=>{
    const u=new URL(route.request().url());
    let file=u.pathname.slice(1)||'index.html';
    if(u.origin!==origin||(!files.has(file)&&!/^bank-logos\/[A-Z]+\.png$/.test(file)))return route.abort();
    if(file==='firebase.js')file='tests/firebase.mock.js';
    return route.fulfill({path:path.join(root,file)});
  });
  await page.goto(origin+'/?ledger');
  await page.waitForFunction(()=>document.getElementById('hero-balance').textContent==='10.000.000đ');
  const snap=async name=>{if(process.env.MOBILE_SNAPSHOTS)await page.screenshot({path:path.join(process.env.MOBILE_SNAPSHOTS,name+'.png')});};
  const has=selector=>page.locator(selector).isVisible();
  const tap=sel=>page.locator(sel).tap();
  const expectText=async (sel,value)=>assert.equal((await page.locator(sel).innerText()).trim(),value,sel);
  const waitHidden=selector=>page.waitForSelector(selector,{state:'hidden'});
  const paste=async value=>page.locator('#txn-amount').evaluate((el,text)=>{
    el.value=text;el.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertFromPaste',data:text}));
  },value);
  const ledger=()=>page.evaluate(()=>window.__previewData());
  const noOverflow=async sel=>assert.equal(await page.locator(sel).evaluate(el=>el.scrollWidth>el.clientWidth+1),false,sel);
  await snap('home');
  assert((await page.locator('#hero-balance').boundingBox()).y<(await page.locator('#kpi-wallet').boundingBox()).y);
  await tap('#wallet-eye');
  await expectText('#hero-balance','••••••');await expectText('#kpi-wallet','••••••');
  await tap('.wallet-actions .note-link');assert(!await has('#modal-wallet'));
  await tap('.wallet-actions .notebook-add');assert(!await has('#modal-balance-note'));
  await tap('#wallet-eye');await tap('.wallet-actions .notebook-add');
  assert(await has('#modal-balance-note'));await page.fill('#bn-amount','');await tap('#modal-balance-note .mbtn-save');assert(await has('#modal-balance-note'));
  await tap('#modal-balance-note .mbtn-cancel');
  await tap('.quick-action:nth-child(2)');
  await page.fill('#txn-name','Ăn trưa');
  assert.equal(await page.locator('#txn-date').inputValue(),await page.locator('#txn-date').getAttribute('max'));
  for(const bad of ['50k','50.00','1.234,05','9007199254740992']){
    await paste(bad);
    assert(await page.locator('#txn-save').isDisabled());
    assert(await has('#txn-amount-error'));
    assert.equal(Object.values((await ledger()).txns).flat().length,0);
  }
  await page.fill('#txn-amount','');await page.locator('#txn-amount').pressSequentially('1234567');assert.equal(await page.inputValue('#txn-amount'),'1.234.567');
  await page.locator('#txn-amount').press('Backspace');assert.equal(await page.inputValue('#txn-amount'),'123.456');
  await paste('50.000,00 ₫');await expectText('#txn-save','Lưu 50.000đ');assert.equal(await page.inputValue('#txn-amount'),'50.000');
  await snap('expense');
  await tap('#txn-save');await waitHidden('#modal-txn');
  await expectText('#hero-balance','9.950.000đ');
  assert.equal(Object.values((await ledger()).txns).flat()[0].amount,50000);
  console.log('PASS mobile: wallet first, eye mask, edit/empty-balance guards, amount paste, typing + save');
  await tap('#nav-txn');await tap('#page-txn [aria-label="Tháng sau"]');await expectText('#txn-out-label','Dự chi');
  assert(!await has('#txn-show-all'));
  const toast=await page.locator('#toast').boundingBox(),action=await page.locator('.txn-act.out').boundingBox();
  assert(toast.y+toast.height<=action.y,'Toast must not cover the transaction controls');
  await snap('future');
  await tap('.txn-act.out');assert(!await has('#modal-txn'));assert(await has('#modal-fin'));
  const next=await page.inputValue('#mf-start');assert.equal(await page.inputValue('#mf-repeat'),'month');
  await page.fill('#mf-name','Vé tháng');await page.fill('#mf-amount','75000');await tap('#modal-fin .mbtn-save');await waitHidden('#modal-fin');
  assert.equal((await ledger()).monthlyPlans[next].expense.find(e=>e.name==='Vé tháng').amount,75000);
  await tap('#page-txn .fin-fixed-btn');assert(await page.locator('#monthly-expense .note-link').first().isDisabled());
  await tap('#nav-home');await expectText('#home-in-label','Dự thu');await expectText('#hero-balance','9.950.000đ');
  await tap('.quick-action:first-child');await expectText('#mf-title','Thêm khoản dự thu');await tap('#modal-fin .mbtn-cancel');
  await tap('#nav-txn');await tap('#past-month-banner button');await expectText('#txn-out-label','Chi');
  assert.equal(Object.values((await ledger()).txns).flat().length,1);
  console.log('PASS future-month one-off plan and return to current month; no ledger mutation');
  for (const theme of ['dark','light'])for(const [width,height] of [[320,568],[390,844],[430,932]]){
    await page.setViewportSize({width,height});await page.evaluate(th=>setTheme(th),theme);
    await page.evaluate(()=>switchPage('home'));await noOverflow('#page-home .scroll');
    // The circle behind the wallet is deliberately clipped. Check the content, not its decorative pseudo-element.
    await noOverflow('#hero-balance');await noOverflow('.wallet-actions');await noOverflow('.wallet-balance-card');
    await page.evaluate(()=>openTxnModalType('out'));await paste('1.250.000,00 ₫');
    await noOverflow('#modal-txn .msheet');await noOverflow('#txn-save');
    await page.evaluate(()=>{closeModal('modal-txn');switchPage('txn');});await noOverflow('#page-txn .scroll');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS light/dark 320×568, 390×844, 430×932: home, transaction and amount sheet horizontal fit; no JS errors');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
