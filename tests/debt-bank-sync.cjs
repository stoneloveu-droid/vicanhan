const {chromium}=require('./browser.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),origin='https://debt-bank-sync.invalid';
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const p=await browser.newPage({viewport:{width:320,height:568},isMobile:true,hasTouch:true,locale:'vi-VN',
    timezoneId:'Asia/Ho_Chi_Minh',reducedMotion:'reduce',serviceWorkers:'block'});
  p.setDefaultTimeout(16000);
  await p.clock.setFixedTime(new Date('2026-12-13T05:00:00Z'));
  const errors=[],remote=[];p.on('pageerror',e=>errors.push(e.message));
  let saved;
  const mock=fs.readFileSync(path.join(root,'tests/firebase.mock.js'),'utf8');
  await p.route('**/*',route=>{
    const u=new URL(route.request().url()),f=u.pathname.slice(1)||'index.html';
    if(u.origin!==origin){if(route.request().resourceType()==='image')remote.push(u.href);return route.abort()}
    if(f==='firebase.js')return route.fulfill({contentType:'text/javascript',body:mock+(saved?
      '\ndata='+JSON.stringify(saved)+';':"\ndata.debts[0].name='TD - VPBANK';data.debts[1].name='Vay SHINHAN';")});
    if(!/^[a-z0-9.-]+\.(css|js|html|png)$/.test(f)&&!/^bank-logos\/[A-Z]+\.png$/.test(f))return route.abort();
    return route.fulfill({path:path.join(root,f)});
  });
  const tap=s=>p.locator(s).first().tap();
  const ledger=()=>p.evaluate(()=>window.__previewData());
  const logo=async(s,code)=>{
    if(s==='#wa-rail'&&!await p.locator('.preview-holdings').evaluate(e=>e.open))await tap('.preview-holdings summary');
    const el=p.locator(s+' img[src$="/'+code+'.png"]').first();
    await el.waitFor({state:'visible'});
    await el.evaluate(r=>r.decode());
  };
  const save=async()=>{await tap('#md-save');await p.waitForSelector('#modal-debt',{state:'hidden'})};
  const open=async()=>{await tap('#md-bank-open');await p.waitForSelector('#bank-picker[open]')};
  const select=async code=>{await tap('.bp-option[data-bank="'+code+'"]');await p.waitForSelector('#bank-picker',{state:'hidden'})};
  const goDebt=async()=>{await tap('#nav-paid');await p.waitForSelector('#page-paid.active')};
  await p.goto(origin+'/');
  await logo('#wa-rail','VPB');
  const before=await ledger();
  await goDebt();
  await logo('#dc-demo-card','VPB');await logo('#dc-demo-loan','SHINHAN');
  await logo('#wa-calendar [data-debt-id="demo-loan"]','SHINHAN');
  await tap('#dc-demo-loan .debt-row-open');await logo('#ddetail-content','SHINHAN');
  await tap('.dd-edit-debt');await logo('#md-bank-open','SHINHAN');
  assert.equal(await p.inputValue('#md-name'),'Vay SHINHAN');
  await open();
  assert.equal(await p.locator('.bp-option img').count(),13);
  if(process.env.BANK_SYNC_SNAP)await p.screenshot({path:process.env.BANK_SYNC_SNAP});
  assert.equal(await p.locator('.bp-option[aria-pressed=true]').getAttribute('data-bank'),'SHINHAN');
  assert(await p.locator('#bank-picker-list').evaluate(x=>x.scrollHeight>x.clientHeight&&x.scrollWidth<=x.clientWidth+1));
  assert(await p.locator('#bank-picker').evaluate(x=>{const r=x.getBoundingClientRect();return r.width<=innerWidth&&r.top>=0&&r.bottom<=innerHeight+1}));
  await p.keyboard.press('Escape');
  assert(await p.isVisible('#modal-debt'));assert(!await p.isVisible('#bank-picker'));
  assert.deepEqual(await ledger(),before);
  await open();await select('BIDV');await logo('#md-bank-open','BIDV');
  assert.equal(await p.inputValue('#md-name'),'Vay SHINHAN');
  await save();saved=await ledger();
  const oldLoan=before.debts[1],loan=saved.debts[1];
  assert.equal(loan.bankCode,'BIDV');
  for(const f of ['name','principal','payDay','rate','totalTerm','curTerm','method'])assert.equal(loan[f],oldLoan[f]);
  assert.deepEqual(Object.values(saved.txns).flat(),Object.values(before.txns).flat().filter(t=>!t.isSaving));
  assert.deepEqual(saved.ticks,before.ticks);
  await logo('#dc-demo-loan','BIDV');await logo('#wa-calendar [data-debt-id="demo-loan"]','BIDV');
  await p.setViewportSize({width:430,height:932});
  await p.reload();await logo('#wa-rail','VPB');
  await tap('#nav-settings');await tap('.management-link');
  await logo('#list-tc','BIDV');await logo('#list-td','VPB');
  await tap('#list-td .manage-edit-row');await open();await select('OCB');
  await logo('#md-bank-open','OCB');await save();
  await tap('#list-td .manage-edit-row');await tap('#md-card-plan button');
  await logo('#cm-mark','OCB');await tap('#cm-close');
  await tap('#nav-home');await logo('#wa-rail','OCB');
  await goDebt();await logo('#dc-demo-card','OCB');
  await tap('#dc-demo-loan .debt-row-open');await tap('.dd-edit-debt');await open();await select('OTHER');await save();
  assert.equal((await ledger()).debts[1].bankCode,'OTHER');assert.equal(await p.locator('#dc-demo-loan .wa-logo img').count(),0);
  assert.deepEqual(errors,[]);assert.deepEqual(remote,[]);
  console.log('PASS logo menu, Escape, legacy names, explicit Other, reload, debt/calendar/detail, edit and plan preview, 320/430, no ledger change.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
