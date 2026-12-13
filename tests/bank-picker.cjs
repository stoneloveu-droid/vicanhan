// Isolated browser fixture. The mock snapshot alone survives reload.
(async()=>{
const {chromium}=require('./browser.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),origin='https://wallet-bank.invalid';
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'vi-VN',timezoneId:'Asia/Ho_Chi_Minh',reducedMotion:'reduce',serviceWorkers:'block'});
 const errors=[],remote=[];let saved,blockLogo=false;
 page.on('pageerror',e=>errors.push(e.message));
 await page.clock.setFixedTime(new Date('2026-12-13T05:00:00Z'));
 page.setDefaultTimeout(25000);
 await page.route('**/*',route=>{
   const url=new URL(route.request().url()),file=url.pathname.slice(1)||'index.html';
   if(url.origin!==origin){if(route.request().resourceType()==='image')remote.push(url.href);return route.abort()}
   if(file==='firebase.js'){
     const mock=fs.readFileSync(path.join(root,'tests/firebase.mock.js'),'utf8');
     return route.fulfill({contentType:'text/javascript',body:mock+(saved?`\ndata=${JSON.stringify(saved)};`:"\ndata.debts[0].id='tp';data.debts[0].name='Thẻ gia đình';")});
   }
   if(blockLogo&&file==='bank-logos/VPB.png')return route.abort();
   if(!/^[a-z0-9-]+(?:\.[a-f0-9]{12})?\.(css|html|js|png)$/.test(file)&&!/^bank-logos\/[A-Z]+\.png$/.test(file))return route.abort();
   return route.fulfill({path:path.join(root,file)});
 });
 const snap=async id=>{if(process.env.BANK_SHOTS)await page.screenshot({path:path.join(process.env.BANK_SHOTS,id+'.png')})};
 const tap=s=>page.locator(s).first().tap();
 const state=()=>page.evaluate(()=>window.__previewData());
 const wait=async()=>{await page.waitForSelector('#wa-rail .wa-plastic',{state:'attached'});if(!await page.locator('.preview-holdings').evaluate(e=>e.open))await page.locator('.preview-holdings summary').tap();};
 const logo=async (scope,code)=>{
   const img=page.locator(scope+' .wa-logo img').first();
   await img.waitFor();
   assert.equal(await img.getAttribute('src'),'./bank-logos/'+code+'.png');
   await img.evaluate(el=>el.decode());
   assert.deepEqual(await img.evaluate(el=>[el.naturalWidth,el.naturalHeight]),[512,512]);
 };
 const manage=async()=>{await tap('#nav-settings');await tap('#page-settings .management-link')};
 const edit=()=>tap('#list-td .manage-edit-row');
 const close=()=>page.keyboard.press('Escape');
 const choose=code=>page.selectOption('#md-bank-code',code,{force:true});
 const customName=async name=>{if(!await page.isVisible('#md-name'))await tap('#md-name-toggle');await page.fill('#md-name',name)};
 const save=async()=>{await tap('#modal-debt .mbtn-save');await page.waitForSelector('#modal-debt',{state:'hidden'})};
 const form=async()=>{
   assert.deepEqual(await page.evaluate(()=>{
     const sheet=document.querySelector('#modal-debt .msheet'),top=sheet.getBoundingClientRect().top;
     const title=document.querySelector('#md-title').getBoundingClientRect();
     return [sheet.scrollWidth<=sheet.clientWidth+1,sheet.scrollTop===0,top>=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-t'))-1,title.top>=top,title.bottom<innerHeight];
   }),[true,true,true,true,true]);
 };
 await page.goto(origin+'/');await wait();
 await logo('#wa-rail','TPB');
 await manage();
 for(const [width,height] of [[320,568],[390,844],[430,932]]){
   await page.setViewportSize({width,height});
   await page.evaluate(()=>{const root=document.documentElement;root.style.setProperty('--safe-t','47px');root.style.setProperty('--safe-b','34px')});
   await edit();await form();
   await logo('#md-bank-preview','TPB');
   assert.equal(await page.inputValue('#md-bank-code'),'TPB');
   assert.equal(await page.inputValue('#md-name'),'Thẻ gia đình');
   await choose('VPB');await logo('#md-bank-preview','VPB');
   assert.equal(await page.inputValue('#md-name'),'VPBank · Tín dụng');
   await snap('edit-'+width);
   await page.setViewportSize({width,height:Math.max(320,height-310)});
   await page.fill('#md-note-td','Kiểm tra bàn phím');
   await page.locator('#modal-debt .mbtn-save').scrollIntoViewIfNeeded();
   const bounds=await page.locator('#modal-debt .mbtn-save').boundingBox();
   assert(bounds.y>=0&&bounds.y+bounds.height<=Math.max(320,height-310));
   await close();await page.setViewportSize({width,height});
 }
 await page.setViewportSize({width:390,height:844});await edit();await form();
 const codes=await page.locator('#md-bank-code option').evaluateAll(options=>options.map(o=>o.value));
 assert.equal(codes.length,14);
 for(const code of codes.filter(c=>c!=='OTHER')){await choose(code);await logo('#md-bank-preview',code)}
 await choose('VPB');await customName('Thẻ gia đình');await save();saved=await state();
 assert.equal(saved.debts[0].bankCode,'VPB');assert.equal(saved.debts[0].name,'Thẻ gia đình');
 await page.reload();await wait();await logo('#wa-rail','VPB');await snap('bank-home');
 await tap('#wallet-eye');await tap('.wa-plastic');assert.equal(await page.locator('.modal-bg.open').count(),0);
 assert(!/\d.*đ/i.test(await page.locator('#wa-rail').innerText()));
 await tap('#wallet-eye');await tap('.wa-plastic');await logo('#ddetail-content','VPB');await snap('bank-detail');await close();
 await tap('#nav-paid');await logo('#card-list','VPB');
 await manage();await logo('#list-td','VPB');await edit();
 assert.equal(await page.inputValue('#md-bank-code'),'VPB');
 await choose('OTHER');await customName('TPBank');await save();saved=await state();
 assert.equal(saved.debts[0].bankCode,'OTHER');await page.reload();await wait();
 assert.equal(await page.locator('.wa-plastic').first().getAttribute('data-brand'),'CARD');
 await manage();await tap('#page-finance [onclick*="openDebtModal"][onclick*="td"]');await form();
 await choose('VIB');assert.equal(await page.inputValue('#md-name'),'VIB · Tín dụng');
 await customName('Du lịch');await choose('OCB');assert.equal(await page.inputValue('#md-name'),'OCB · Tín dụng');
 await customName('Du lịch');
 await page.fill('#md-payday','17');await page.fill('#md-limit','15000000');await page.fill('#md-used','4300000');await page.fill('#md-monthly-td','300000');await save();
 saved=await state();assert.equal(saved.debts.find(d=>d.name==='Du lịch').bankCode,'OCB');
 await page.reload();await wait();await logo('#wa-rail','OCB');
 await manage();await tap('#list-tc .manage-edit-row');assert(!await page.locator('#md-bank-code').isVisible());await close();
 // Missing files fall back to the original vector badge. No CDN retry.
 await edit();blockLogo=true;await choose('VPB');
 await page.waitForFunction(()=>document.querySelector('#md-bank-preview .wa-logo svg')&&!document.querySelector('#md-bank-preview img'));
 await close();assert.deepEqual(remote,[]);assert.deepEqual(errors,[]);
 console.log('PASS 13 local PNGs, legacy/explicit/neutral, edit+new+reload, custom name, finance/debt/detail, mask, safe areas & short viewport 320/390/430, missing-file fallback.');
}finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
