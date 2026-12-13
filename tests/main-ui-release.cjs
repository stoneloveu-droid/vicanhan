// Release checks against mock-only fixtures. No Firebase service or real wallet access.
const {chromium}=require('./browser.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'), baseline=process.env.VI_BASELINE,origin='https://vi-main-ui.invalid';
const mock=fs.readFileSync(path.join(root,'tests/firebase.mock.js'),'utf8')+`
 data.debts[0].bankCode='OCB';data.debts[0].name='Thẻ thử';
 data.debts[1].bankCode='SHINHAN';data.debts[1].name='Khoản vay thử';
 data.txns[month]=data.txns[month].filter(t=>!t.isSaving).map(t=>({...t,date:month+'-12'}));
`;
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--disable-gpu']});
 try {
 const make=async(dir)=>{
  const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'vi-VN',
    timezoneId:'Asia/Ho_Chi_Minh',reducedMotion:'reduce',serviceWorkers:'block'});
  const errors=[],network=[];p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(18000);
  await p.clock.setFixedTime(new Date('2026-12-13T04:00:00Z'));
  await p.route('**/*',route=>{
   const u=new URL(route.request().url()),f=u.pathname.slice(1)||'index.html';
   if(u.origin!==origin)return route.abort();
   network.push(f);
   if(f==='firebase.js')return route.fulfill({contentType:'text/javascript',body:mock});
   if(!/^[a-z0-9.-]+\.(css|html|js|png)$/.test(f)&&!/^bank-logos\/[A-Z]+\.png$/.test(f))return route.abort();
   return route.fulfill({path:path.join(dir,f)});
  });
  await p.goto(origin+'/');
  await p.waitForFunction(()=>document.querySelector('#hero-balance').textContent.endsWith('đ'));
  return {p,errors,network};
 };
 const {p,errors,network}=await make(root);
 const ledger=()=>p.evaluate(()=>window.__previewData());
 const start=await ledger();
 const amounts=page=>page.evaluate(()=>Object.fromEntries(['hero-balance','hero-reserved','kpi-wallet'].map(id=>[id,document.getElementById(id).textContent])));
 if(baseline){const {p:base}=await make(baseline);assert.deepEqual(await amounts(p),await amounts(base));await base.close();}
 assert.equal(network.includes('chart.umd.js'),false);
 assert.equal(network.includes('wallet-scene.js'),false);
 assert.equal(await p.locator('#page-home').getByText('Báo cáo tháng',{exact:true}).count(),0);
 const tap=s=>p.locator(s).first().tap();
 for(const [width,height] of [[320,568],[390,844],[430,723]]){
   await p.setViewportSize({width,height});
   for(const key of ['home','paid','txn','report','settings']){
    await tap('#nav-'+key);
    assert(await p.locator('.page.active > .scroll').evaluate(e=>e.scrollWidth<=e.clientWidth+1),key+' overflow '+width);
   }
 }
 await tap('#nav-home');await p.emulateMedia({reducedMotion:'no-preference'});
 await p.locator('#wallet-stage[data-scene="ready"] canvas').waitFor();
 assert.match(await p.getAttribute('#wallet-stage','data-engine'),/^three-(canvas|webgl)$/);
 await p.emulateMedia({reducedMotion:'reduce'});
 assert.deepEqual(await ledger(),start);
 await tap('#nav-txn');await tap('.report-open');
 assert.equal(await p.locator('#page-month-report.active').count(),1);
 await p.waitForFunction(()=>typeof Chart!=='undefined');
 assert.equal(network.filter(x=>x==='chart.umd.js').length,1);
 await tap('#report-groups summary');
 await tap('#nav-home');await tap('#nav-txn');await tap('.report-open');
 assert.equal(await p.locator('#report-groups details[open]').count(),1);
 await tap('#nav-home');await tap('#wallet-eye');await tap('#nav-txn');await tap('.report-open');
 assert.equal(await p.textContent('#available-amount'),'••••••');
 assert.equal(await p.locator('#report-groups details').count(),0);
 await tap('#nav-home');await tap('#wallet-eye');
 await tap('#nav-settings');await tap('.management-link');await tap('.group-jumps [data-jump="tc"]');
 assert.equal(await p.evaluate(()=>document.activeElement.id),'group-tc');
 assert.equal(await p.locator('#list-income .entry-badge').count(),1);
 assert.equal(await p.locator('#list-expense .entry-badge').count(),1);
 assert.equal(await p.locator('#list-td img, #list-tc img').count(),2);
 await tap('#list-tc .manage-edit-row');
 assert.equal(await p.textContent('#md-bank-value'),'Shinhan Bank');
 await tap('#modal-debt .mbtn-cancel');
 await tap('#nav-txn');await tap('.txn-act.out');
 const disp=await p.context().newCDPSession(p);
 const pull=async(dy,selector='.txn-sheet-head')=>{
   const a=await p.locator(selector).boundingBox();
   const make=y=>[{x:a.x+a.width/2,y,id:1}];
   const y=a.y+a.height/2;
   await disp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:make(y)});
   for(let i=1;i<=10;i++)await disp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:make(y+dy*i/10)});
   await disp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 };
 await pull(35);assert(await p.isVisible('#modal-txn'));
 await pull(125);await p.waitForSelector('#modal-txn',{state:'hidden'});
 await tap('.txn-act.out');await p.fill('#txn-name','Giao dịch thử');await p.fill('#txn-amount','250000');
 await pull(120);await p.waitForSelector('#ca-cancel');await tap('#ca-cancel');
 assert.equal(await p.inputValue('#txn-name'),'Giao dịch thử');
 assert.deepEqual(await ledger(),start);
 await tap('#txn-save');await p.waitForSelector('#modal-txn',{state:'hidden'});
 const after=await ledger();
 const added=Object.values(after.txns).flat().filter(t=>t.name==='Giao dịch thử');
 assert.equal(added.length,1);assert.equal(added[0].amount,250000);
 assert.deepEqual(after.debts,start.debts);
 await tap('#nav-home');await tap('.wallet-actions .notebook-add');
 await p.fill('#bn-amount','10000000');
 await pull(120,'#modal-balance-note .calm-sheet-head');
 await p.waitForSelector('#ca-cancel');await tap('#ca-cancel');
 assert.equal(await p.inputValue('#bn-amount'),'10.000.000');
 assert.deepEqual(await ledger(),after);
 await tap('#modal-balance-note .mbtn-cancel');
 assert.deepEqual(errors,[]);
 console.log('PASS baseline amounts match, 5 tabs and 320/390/430, Three fallback + reduced motion, lazy report + mask, group jumps & logos, drag + draft protection, exactly one successful sample write.');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
