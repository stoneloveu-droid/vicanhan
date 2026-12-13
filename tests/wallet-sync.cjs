// Standalone, loopback-only regression. Use PLAYWRIGHT_EXECUTABLE_PATH as in tests/browser.cjs.
const assert=require('node:assert/strict');
const {readFile}=require('node:fs/promises');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {chromium}=require('./browser.cjs');
const port=Number(process.env.WALLET_TEST_PORT||43671),origin='http://127.0.0.1:'+port;
const server=spawn(process.execPath,[require.resolve('../dev-server.cjs'),'--demo'],{
  env:{...process.env,PORT:String(port)},stdio:['ignore','pipe','inherit']
});

(async()=>{
  let browser;
  try{
    await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Cannot run demo server');})]);
    browser=await chromium.launch({headless:true});
    const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
    const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(6000);
    await p.clock.setFixedTime(new Date('2026-12-13T12:00:00'));
    await p.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin)return route.abort();
      if(url.pathname!=='/firebase.js')return route.continue();
      const mock=await readFile(require.resolve('./firebase.mock.js'),'utf8');
      return route.fulfill({contentType:'text/javascript',body:mock+
        '\nwindow.simulatePeer=(next,notify)=>{data=clone(next);if(notify)listener?.(snapshot());};'});
    });
    await p.goto(origin+'/?ledger');
    await p.waitForFunction(()=>window.__previewData&&document.querySelector('#hero-balance').textContent.includes('10.000.000'));
    const month='2026-12',data=()=>p.evaluate(()=>window.__previewData());
    const peer=(next,notify=true)=>p.evaluate(([s,n])=>window.simulatePeer(s,n),[next,notify]);
    const fixture=await data();
    fixture.txns[month]=[{id:'one',date:month+'-11',name:'Cà phê',amount:50000,accountId:'main',type:'out'}];
    await p.click('#nav-txn');
    const save='#modal-txn .mbtn-save';
    for(const variant of ['changed','deleted','race','unrelated']){
      await peer(fixture);
      await p.locator('.txn-row').filter({hasText:'Cà phê'}).first().click();
      await p.fill('#txn-name','Cà phê sáng');
      const other=structuredClone(fixture);
      if(variant==='deleted')other.txns[month]=[];
      else if(variant==='unrelated')other.loanBook=[];
      else other.txns[month][0].amount=80000;
      await peer(other,variant!=='race');
      await p.click(save);
      if(variant==='unrelated'){
        await p.waitForSelector('#modal-txn',{state:'hidden'});
        assert.equal((await data()).txns[month][0].name,'Cà phê sáng');
        assert.deepEqual((await data()).loanBook,[]);
      }else{
        await p.waitForFunction(()=>document.querySelector('#toast').textContent.includes('đã thay đổi'));
        assert.deepEqual((await data()).txns,other.txns);
        await p.click('#modal-txn .mbtn-cancel');
      }
    }
    console.log('PASS conflicting/deleted edits blocked before and during save; unrelated change retained');
    await p.click('#nav-settings');await p.click('#account-toggle');
    const down=p.waitForEvent('download');
    await p.getByRole('button',{name:'Tải bản sao dữ liệu (JSON)'}).click();
    const exported=JSON.parse(await readFile(await (await down).path(),'utf8'));
    const upload=async file=>{
      const chooser=p.waitForEvent('filechooser');
      await p.getByRole('button',{name:'Khôi phục từ bản sao (JSON)'}).click();
      await (await chooser).setFiles({name:'demo.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(file))});
    };
    await upload({});
    await p.waitForFunction(()=>document.querySelector('#toast').textContent.includes('không hợp lệ'));
    assert.equal(await p.locator('#ca-ok').count(),0);
    const changed=structuredClone(exported);changed.txns[month][0].amount=250000;
    await upload(changed);await p.click('#ca-cancel');
    assert.deepEqual((await data()).txns,exported.txns);
    async function preview(file){
      await upload(file);await p.waitForSelector('#ca-ok');
      assert((await p.locator('body').textContent()).includes('Sau khôi phục:'));
      const download=p.waitForEvent('download');
      await p.click('#ca-ok');
      return JSON.parse(await readFile(await (await download).path(),'utf8'));
    }
    await preview(changed);
    const newer=await data();newer.txns[month][0].amount=90000;
    await peer(newer,false);await p.click('#ca-ok');
    await p.waitForFunction(()=>document.querySelector('#toast').textContent.includes('Ví đã thay đổi'));
    assert.deepEqual((await data()).txns,newer.txns);
    await preview(changed);
    await p.evaluate(()=>window.__failSave=true);
    await p.click('#ca-ok');
    await p.waitForFunction(()=>document.querySelector('#toast').textContent.includes('mất kết nối'));
    assert.deepEqual((await data()).txns,newer.txns);
    await p.evaluate(()=>window.__failSave=false);
    const recovery=await preview(changed);
    assert.deepEqual(recovery.txns,newer.txns);
    await p.click('#ca-ok');
    await p.waitForFunction(()=>window.__previewData().txns['2026-12'][0].amount===250000);
    await preview(recovery);await p.click('#ca-ok');
    await p.waitForFunction(()=>window.__previewData().txns['2026-12'][0].amount===90000);
    assert.deepEqual((await data()).txns,newer.txns);
    assert.deepEqual(errors,[]);
    console.log('PASS export, invalid import, cancellation, racing snapshot, preview, verified rollback file, restore and recovery');
    // Reenter through the actual Settings form, not the pure schedule helper.
    const clean=await data();
    Object.assign(clean,{txns:{},ticks:{},debts:[],income:[],expense:[],
      balanceNotes:[{id:'b',name:'Số dư',accountId:'main',date:month+'-01',amount:5000000,includedTxnIds:[]}],
      automation:{enabled:true,fromMonth:month,skips:{},lastRun:month+'-13',debtHistoryVersion:2}});
    await peer(clean);
    await p.click('#account-toggle');
    await p.click('.management-link');
    await p.getByRole('button',{name:/Thêm khoản vay/}).click();
    for(const [name,value] of Object.entries({name:'Khoản vay thử',payday:'5',principal:'12000000',rate:'0',totalterm:'12','disburse-date':month+'-10',curterm:'0'})){
      await p.fill('#md-'+name,value);
    }
    await p.click('#modal-debt .mbtn-save');
    await p.waitForSelector('#modal-debt',{state:'hidden'});
    const result=await data();
    assert.equal(result.debts[0].curTerm,0);
    assert.equal(Object.values(result.txns).flat().length,0);
    await p.click('#nav-home');
    assert.equal(await p.locator('#hero-balance').textContent(),'5.000.000đ');
    assert.deepEqual(errors,[]);
    console.log('PASS creating loan in Settings: zero instalments before disbursement and original balance preserved');
    // The payment day can be valid even though disbursement is still in the future.
    const sample=await data();
    sample.debts=[{id:'pending',name:'Giải ngân ngày mai',type:'tc',principal:12000000,rate:0,totalTerm:12,curTerm:0,startMonth:month,payDay:25,disburseDate:month+'-14'}];
    await peer(sample);
    await p.click('#nav-paid');
    await p.click('#cb-pending');
    await p.waitForFunction(()=>document.querySelector('#toast').textContent.includes('chưa đến ngày giải ngân'));
    assert.equal((await data()).debts[0].curTerm,0);
    assert.equal(Object.values((await data()).txns).flat().length,0);
    assert.deepEqual(errors,[]);
    console.log('PASS manual payment before disbursement blocked; restore network failure leaves wallet unchanged');
    // Operate on a loan due this month, including settling and undoing its last term.
    const due=await data();
    due.debts=[{id:'due',name:'Kỳ cuối',type:'tc',principal:1000000,rate:0,totalTerm:1,curTerm:0,
      startMonth:month,payDay:5,disburseDate:month+'-01'}];
    due.automation.lastRun=month+'-04';
    await peer(due);
    await p.waitForFunction(()=>window.__previewData().debts[0].settled);
    const toggle=async paid=>{
      await p.click('#cb-due');
      await p.waitForFunction(flag=>!!window.__previewData().ticks['2026-12']?.due===flag,paid);
      const state=await data();
      assert.equal(state.debts[0].curTerm,paid?1:0);
      assert.equal(state.debts[0].settled,paid);
      assert.equal(state.txns[month].length,paid?1:0);
      return state;
    };
    const undone=await toggle(false);
    assert.equal(undone.automation.skips[month+'|debt|due'],true);
    const manual=await toggle(true);
    assert(!manual.txns[month][0].automatic);
    assert.equal(manual.txns[month][0].id,manual.ticks[month].due.txnId);
    await toggle(false);
    await p.clock.setFixedTime(new Date('2027-01-01T12:00:00'));
    await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    await p.waitForFunction(()=>window.__previewData().automation.lastRun==='2027-01-01');
    const rollover=await data();
    assert.equal(rollover.ticks[month]?.due,undefined);
    assert.equal(rollover.debts[0].curTerm,0);
    assert.equal(rollover.debts[0].settled,false);
    assert.equal(Object.values(rollover.txns).flat().length,0);
    await p.click('#nav-home');
    assert.equal(await p.locator('#hero-balance').textContent(),'5.000.000đ');
    assert.deepEqual(errors,[]);
    console.log('PASS final-term undo, manual re-record, second undo and December–January rollover');
  }finally{if(browser)await browser.close();server.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
