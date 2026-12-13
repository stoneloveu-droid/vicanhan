// Isolated browser fixture. The mock snapshot alone survives reload.
(async()=>{
const {chromium}=require('./browser.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),origin='https://wallet-bank.invalid';
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'vi-VN',timezoneId:'Asia/Ho_Chi_Minh',reducedMotion:'reduce',serviceWorkers:'block'});
 const errors=[],remote=[];let saved;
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

 await edit();assert.equal(await page.inputValue('#md-name'),'Thẻ gia đình');
 assert.equal(await page.innerText('#md-name-preview'),'Thẻ gia đình');
 assert(!await page.isVisible('#md-name'));assert(!await page.isVisible('#md-limit'));
 const existing=(await state()).debts[0];
 const vnd=n=>n.toLocaleString('vi-VN')+'đ';
 assert.equal(await page.innerText('#md-available'),vnd(existing.limit-existing.used));
 await tap('#md-card-details summary');
 await page.fill('#md-limit','10000000');
 assert.equal(await page.innerText('#md-available'),'0đ');
 assert.equal(await page.innerText('#md-available-note'),'Vượt hạn mức 2.500.000đ');
 await page.fill('#md-limit','');assert.equal(await page.innerText('#md-available'),'—');
 await page.fill('#md-limit',String(existing.limit));
 await tap('#md-card-details summary');
 await page.fill('#md-note-td','Ghi chú giữ tên');await save();assert.equal((await state()).debts[0].name,'Thẻ gia đình');
 const initial=await state(); // First save normalizes this legacy fixture before our rollover edit.
 await edit();await choose('VPB');assert.equal(await page.inputValue('#md-name'),'VPBank · Tín dụng');
 await page.selectOption('#md-tracking','rollover');
 assert.equal(await page.inputValue('#md-name'),'VPBank · Đáo hạn');
 assert(!await page.isVisible('#md-roll-amount'));
 assert(await page.isChecked('#md-roll-override'));
 await page.check('#md-roll-partial');
 await page.fill('#md-roll-amount','5000000');await page.fill('#md-roll-fee','90000');
 assert.equal(await page.innerText('#md-roll-rate'),'1,8%/tháng');
 assert.equal(await page.inputValue('#md-monthly-td'),'650.000');
 assert((await page.innerText('#md-roll-hint')).includes('650.000đ'));
 for(const [width,height] of [[320,568],[390,844],[430,932]]){
   await page.setViewportSize({width,height});
   await page.evaluate(()=>{ const root=document.documentElement;root.style.setProperty('--safe-t','47px');root.style.setProperty('--safe-b','34px');document.querySelector('#modal-debt .msheet').scrollTop=0;});
   await form();await logo('#md-bank-preview','VPB');
   await snap('top-'+width);await page.locator('#md-monthly-td').scrollIntoViewIfNeeded();await snap('fields-'+width);
 }
 await page.setViewportSize({width:390,height:844});
 await page.fill('#md-roll-amount','12500001');await tap('#modal-debt .mbtn-save');assert(await page.isVisible('#modal-debt'));assert.equal((await state()).debts[0].rollover,undefined);
 await page.fill('#md-roll-amount','5000000');await page.fill('#md-roll-fee','');await tap('#modal-debt .mbtn-save');assert(await page.isVisible('#modal-debt'));
 await page.fill('#md-roll-fee','0');assert.equal(await page.innerText('#md-roll-rate'),'0%/tháng');
 await page.fill('#md-roll-fee','90000');await save();saved=await state();
 const d=saved.debts[0];assert.equal(d.name,'VPBank · Đáo hạn');assert.equal(d.autoCardName,true);
 assert.deepEqual(d.rollover,{amount:5000000,fee:90000});assert.equal(d.used,12500000);assert.equal(d.monthly,650000);
 assert.deepEqual(saved.ticks,initial.ticks);assert.deepEqual(saved.txns,initial.txns);assert.deepEqual(saved.balanceNotes,initial.balanceNotes);
 await page.reload();await wait();await logo('#wa-rail','VPB');await snap('home');
 for(const s of ['VPBank · Đáo hạn','90.000đ','1,8%/tháng','12.500.000đ'])assert((await page.innerText('#wa-rail')).includes(s),s);
 await tap('#wallet-eye');assert(!/90\.000|1,8%|12\.500/.test(await page.innerText('#wa-rail')));await tap('#wallet-eye');
 await tap('.wa-plastic');await logo('#ddetail-content','VPB');await snap('detail');
 for(const s of ['5.000.000đ','90.000đ','1,8%/tháng','650.000đ'])assert((await page.innerText('#ddetail-content')).includes(s),s);
 await close();await tap('#nav-paid');await snap('debts');assert((await page.innerText('#card-list')).includes('1,8%/tháng'));
 await manage();await edit();assert.equal(await page.inputValue('#md-roll-amount'),'5.000.000');
 assert(await page.isChecked('#md-roll-override'));
 await page.uncheck('#md-roll-partial');await page.uncheck('#md-roll-override');
 assert(!await page.isVisible('#md-roll-amount'));assert(!await page.isVisible('#md-monthly-td'));
 assert.equal(await page.innerText('#md-roll-summary-value'),'90.000đ');
 assert.equal(await page.innerText('#md-roll-rate'),'0,72%/tháng');
 await save();saved=await state();
 assert.deepEqual(saved.debts[0].rollover,{amount:12500000,fee:90000});assert.equal(saved.debts[0].monthly,90000);
 assert.deepEqual(saved.ticks,initial.ticks);assert.deepEqual(saved.txns,initial.txns);
 await page.reload();await wait();await manage();await edit();
 assert(!await page.isVisible('#md-monthly-td'));assert(!await page.isVisible('#md-roll-amount'));
 await page.fill('#md-roll-fee','0');assert.equal(await page.innerText('#md-roll-summary-value'),'0đ');await save();
 assert.equal((await state()).debts[0].monthly,0);
 await edit();await page.selectOption('#md-tracking','regular');await page.fill('#md-monthly-td','650000');assert.equal(await page.inputValue('#md-name'),'VPBank · Tín dụng');await save();
 assert.equal((await state()).debts[0].rollover,undefined);
 console.log('PASS rollover amount vs principal/limit, fee and zero, names, schedule/records unaffected, reload, optional removal, eye protection and 320/390/430.');

 assert.deepEqual(remote,[]);assert.deepEqual(errors,[]);
}finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
