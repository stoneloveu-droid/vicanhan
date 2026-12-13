// Offline end-to-end: only the repo's Firebase fixture is allowed to run.
const {chromium}=require('./browser.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const origin='https://wallet-preview.invalid';
const banks=[
 {id:'sample-tp',name:'TPBank',type:'td',used:8600000,limit:35000000,monthly:172000,payDay:15},
 {id:'sample-vp',name:'VPBank',type:'td',used:4200000,limit:15000000,monthly:105000,payDay:19},
 {id:'sample-vib',name:'VIB',type:'td',used:3600000,limit:20000000,monthly:720000,payDay:18},
 {id:'sample-ocb',name:'OCB',type:'td',used:2700000,limit:10000000,monthly:450000,payDay:9}
];
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
 const page=await browser.newPage({viewport:{width:430,height:932},isMobile:true,hasTouch:true,locale:'vi-VN',timezoneId:'Asia/Ho_Chi_Minh',reducedMotion:'reduce',serviceWorkers:'block'});
 const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 await page.clock.setFixedTime(new Date('2026-12-13T05:00:00Z'));
 page.setDefaultTimeout(20000);
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());if(url.origin!==origin)return route.abort();
  const file=url.pathname.slice(1)||'index.html';
  if(file==='firebase.js'){
   const mock=fs.readFileSync(path.join(root,'tests/firebase.mock.js'),'utf8');
   return route.fulfill({contentType:'text/javascript',body:mock+"\nif(location.search.includes('wallet-test'))data.debts="+JSON.stringify(banks)+";"});
  }
  if(!/^[a-z0-9-]+(?:\.[a-f0-9]{12})?\.(css|html|js|png)$/.test(file)&&!/^bank-logos\/[A-Z]+\.png$/.test(file))return route.abort();
  return route.fulfill({path:path.join(root,file)});
 });
 const snap=async id=>{if(process.env.WA_SHOTS)await page.screenshot({path:path.join(process.env.WA_SHOTS,id+'.png')})};
 const load=async q=>{await page.goto(origin+'/?'+q);await page.waitForFunction(()=>document.querySelector('#hero-balance')?.textContent.includes('đ'));};
 const ledger=()=>page.evaluate(()=>window.__previewData());
 const tap=selector=>page.locator(selector).first().tap();
 const txt=s=>page.locator(s).first().innerText();
 await load('wallet-test');
 await snap('wallet-a');
 const initial=await ledger();
 assert.equal(await txt('#hero-balance'),'30.000.000đ');
 assert.equal(await txt('#wa-debt'),'19.100.000đ');
 assert.deepEqual(await page.locator('.wa-plastic').evaluateAll(cards=>cards.map(b=>b.dataset.brand)),['TPB','VPB','VIB','OCB']);
 assert((await txt('.wa-plastic')).includes('8.600.000đ'));
 await tap('#wallet-eye');
 for(const sel of ['#wa-rail .wallet-stack-head > strong','#remaining-items .remaining-row strong','#hero-reserved','#wa-debt']) assert((await page.locator(sel).allTextContents()).every(v=>v==='••••••'),sel);
 await tap('.wa-plastic');await tap('#preview-expense-toggle');await tap('#remaining-items button');await tap('#preview-expense-toggle');assert(!await page.locator('.modal-bg.open').count());
 await snap('wallet-mask');await tap('#wallet-eye');
 await tap('.wa-plastic');await page.locator('#modal-debt-detail.open .wa-mark').waitFor();
 await page.keyboard.press('Escape');
 await tap('#nav-paid');await snap('wallet-calendar');
 assert.equal(await page.locator('#wa-calendar [aria-pressed=true]').getAttribute('data-day'),'15');
 assert((await txt('.wa-day-list')).includes('TPBank'));
 await tap('#wa-calendar [data-day="18"]');assert((await txt('.wa-day-list')).includes('VIB'));
 assert.equal(await page.locator('.modal-bg.open').count(),0);
 await tap('#wa-calendar [data-step="-1"]');await tap('#wa-calendar [data-day="9"]');assert((await txt('.wa-day-list')).includes('Quá hạn'));
 await tap('#wa-calendar [data-step="0"]');assert.equal(await page.locator('#wa-calendar [aria-pressed=true]').getAttribute('data-day'),'13');
 assert.deepEqual(await ledger(),initial);
 console.log('PASS actual home→eye→bank→debt detail→Nợ→calendar, no mutations');
 for(const theme of ['light','dark'])for(const width of [320,390,430,1440]){
   await page.setViewportSize({width,height:width===320?568:900});
   const overflow=await page.evaluate(theme=>{
    setTheme(theme);const bad=[];
    for(const tab of ['home','paid']){
      switchPage(tab);
      for(const el of document.querySelectorAll('.page.active>.scroll,.page.active .wa-day,.page.active .wa-row,.page.active .wa-section,.page.active .wallet-actions,.page.active .wc-top')){
       if(el.scrollWidth>el.clientWidth+1)bad.push([el.className,el.scrollWidth,el.clientWidth]);
      }
    }return bad;
   },theme);
   assert.deepEqual(overflow,[],JSON.stringify({width,theme,overflow}));
 }
 await page.setViewportSize({width:390,height:844});await page.evaluate(()=>setTheme('light'));await snap('wallet-calendar-light');
 await page.evaluate(()=>switchPage('home'));await snap('wallet-light');
 await load('ledger');assert.equal(await page.locator('#wa-card-total').isVisible(),false);
 assert(!(await txt('#wa-rail')).includes('TPBank'));
 await tap('#nav-paid');assert(!await page.locator('#wa-calendar').isVisible());
 await load('');assert.equal(await page.locator('.wa-plastic').first().getAttribute('data-brand'),'CARD');
 await load('paid-legacy');await tap('#nav-paid');assert((await txt('.wa-day-list')).includes('Đã trả'));
 await load('long-list');await tap('#nav-paid');assert.equal(await page.locator('.wa-day-list details .debt-stack-row').count(),14);
 assert.deepEqual(errors,[]);console.log('PASS no-debt, unknown, paid, long list; light/dark 320/390/430/1440');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1;});
