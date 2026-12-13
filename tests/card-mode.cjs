// Standalone loopback-only test of the actual Nợ > card > Đổi cách tính journey.
const assert=require('node:assert/strict');
const {readFile}=require('node:fs/promises');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {chromium}=require('./browser.cjs');
const port=Number(process.env.WALLET_TEST_PORT||43794),origin='http://127.0.0.1:'+port;
const server=spawn(process.execPath,[require.resolve('../dev-server.cjs'),'--demo'],{
  env:{...process.env,PORT:String(port)},stdio:['ignore','pipe','inherit']
});
(async()=>{
  let browser;
  try{
    await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Cannot run demo server');})]);
    browser=await chromium.launch({headless:true});
    const p=await browser.newPage({viewport:{width:430,height:932},isMobile:true,hasTouch:true,locale:'vi-VN',reducedMotion:'reduce'});
    const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(6000);
    await p.clock.setFixedTime(new Date('2026-12-13T12:00:00'));
    const mock=(await readFile(require.resolve('./firebase.mock.js'),'utf8'))
      .replace('async function runTransaction(db,fn){','async function runTransaction(db,fn){window.writes++;')
      .replace('setTimeout(()=>fn(a.currentUser),20);','window.identity=fn;setTimeout(()=>fn(a.currentUser),20);');
    await p.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin)return route.abort();
      if(url.pathname!=='/firebase.js')return route.continue();
      return route.fulfill({contentType:'text/javascript',body:mock+
        '\nwindow.writes=0;data.debts[0].name="VIB •• 2408";'+
        'data.debts.push({...data.debts[0],id:"second",name:"Thẻ <phụ> & cá nhân",used:7777777,monthly:123000});'+
        'window.newBalance=()=>{data.debts[0].used=4800000;listener?.(snapshot());};'});
    });
    const data=()=>p.evaluate(()=>window.__previewData());
    const snap=async name=>{if(process.env.CARD_SNAP)await p.screenshot({path:process.env.CARD_SNAP+name+'.png'});};
    const open=async id=>{await p.click('#dc-'+id+' .dcard-top');await p.click('.card-mode-entry');};
    const txt=id=>p.textContent('#cm-'+id);
    const input=id=>p.inputValue('#cm-'+id);
    const noOverflow=async()=>assert(await p.locator('#modal-card-mode .msheet').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    const start=async()=>{
      await p.goto(origin+'/');
      await p.waitForFunction(()=>window.__previewData?.()&&document.querySelector('#nav-paid')?.getClientRects().length);
      await p.click('#nav-paid');
    };
    await start();
    const initial=await data();
    await p.click('#dc-demo-loan .dcard-top');
    assert.equal(await p.locator('.card-mode-entry').count(),0);
    await p.click('#modal-debt-detail .mbtn-cancel');
    await open('demo-card');
    assert.equal(await input('balance'),'12.500.000');assert.equal(await input('monthly'),'650.000');
    assert.equal(await input('first'),'2026-12-25');
    assert.equal(await txt('payment'),'650.000đ');assert.equal(await txt('left'),'12.500.000đ');
    await noOverflow();await snap('fee');
    await p.click('#cm-toggle');
    assert.equal(await p.locator('#cm-rows li').count(),6);
    assert.equal(await p.locator('#cm-rows li').filter({hasText:'Còn 12.500.000đ'}).count(),6);
    await p.click('#cm-toggle');
    await p.click('[data-mode=split]');
    assert(await p.isVisible('#cm-error'));assert(!await p.isVisible('#cm-results'));
    await p.fill('#cm-monthly','250000');
    await p.fill('#cm-total','100k');assert(!await p.isVisible('#cm-results'));
    await p.fill('#cm-total','0');assert.equal(await txt('payment'),'2.083.333đ');
    await p.fill('#cm-total','600000');await p.fill('#cm-first','2027-01-31');
    assert.equal(await txt('payment'),'2.183.333đ');assert.equal(await txt('left'),'10.416.667đ');
    assert.match(await txt('summary'),/1.933.333đ/);assert.match(await txt('summary'),/900.000đ/);
    await noOverflow();await snap('split');
    await p.click('#cm-toggle');
    const rows=await p.locator('#cm-rows li').allTextContents();
    assert.equal(rows.length,6);assert.match(rows[1],/28\/02\/2027/);assert.match(rows[2],/31\/03\/2027/);
    assert.match(rows.at(-1),/2.183.335đ/);assert.match(rows.at(-1),/Còn 0đ/);
    await p.locator('#cm-rows li').last().scrollIntoViewIfNeeded();await snap('schedule');
    await p.fill('#cm-custom','61');assert(!await p.isVisible('#cm-results'));
    await p.fill('#cm-custom','17');assert.equal(await p.locator('#cm-rows li').count(),17);
    await p.click('#cm-terms [data-months="6"]');
    await p.fill('#cm-balance','6000000');assert.equal(await txt('payment'),'1.100.000đ');
    await p.click('#cm-back');
    assert.match(await p.textContent('.card-mode-preview'),/Dự tính · Trả góp · 6 kỳ/);
    assert.match(await p.textContent('.card-mode-preview'),/1.100.000đ/);
    await p.click('#modal-debt-detail .mbtn-cancel');
    await open('second');
    assert.equal(await txt('name'),'Thẻ <phụ> & cá nhân');
    assert.equal(await input('balance'),'7.777.777');assert.equal(await input('total'),'');
    assert.equal(await txt('payment'),'123.000đ');
    await p.click('#cm-close');await open('demo-card');
    assert.equal(await input('balance'),'6.000.000');assert.equal(await input('total'),'600.000');
    assert.equal(await txt('payment'),'1.100.000đ');
    await p.setViewportSize({width:320,height:660});
    await p.evaluate(()=>document.documentElement.setAttribute('data-theme','light'));
    await noOverflow();await snap('light');
    await p.keyboard.press('Escape');assert(!await p.isVisible('#modal-card-mode'));
    assert.deepEqual(await data(),initial);assert.equal(await p.evaluate(()=>window.writes),0);
    await open('demo-card');await p.evaluate(()=>window.newBalance());
    await p.waitForSelector('#modal-card-mode',{state:'hidden'});await open('demo-card');
    assert.equal(await input('balance'),'4.800.000');assert.equal(await input('total'),'');
    await p.fill('#cm-monthly','111');
    await p.evaluate(()=>window.identity({uid:'different-demo',isAnonymous:true}));
    await p.waitForSelector('#modal-card-mode',{state:'hidden'});
    await p.click('#nav-paid');await open('demo-card');
    assert.equal(await input('monthly'),'650.000');
    assert.equal(await p.evaluate(()=>window.writes),0);assert.deepEqual(errors,[]);
    console.log('PASS: both card estimates, exact schedule, custom terms, no writes, fresh snapshot/account changes, 320/430 px');
  }finally{
    await browser?.close();server.kill();
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
