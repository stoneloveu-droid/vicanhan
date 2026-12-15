const assert=require('node:assert/strict');
const {chromium}=require('./browser.cjs');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  p.setDefaultTimeout(9000);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/firebase.js*',r=>r.fulfill({path:__dirname+'/firebase.mock.js',contentType:'text/javascript'}));
  await p.goto('http://127.0.0.1:4173/?long-list');
  await p.waitForSelector('#page-home.active');
  const menu={home:'home',paid:'paid',txn:'txn','month-report':'txn',report:'report','tool-loanbook':'report','tool-interest':'report','tool-saving-calc':'report','tool-schedule':'report','tool-analyze':'report',settings:'settings',finance:'settings',monthly:'txn'};
  const check=async(key)=>{
   const page=p.locator('#page-'+key);
   await page.waitFor({state:'visible'});
   assert.equal(await p.locator('.page.active').count(),1,key);
   assert.equal(await p.locator('#nav-'+menu[key]).getAttribute('aria-current'),'page',key);
   const geom=await page.evaluate(page=>{
     const view=page.querySelector('.scroll'),b=view?.getBoundingClientRect();
     return {overflow:document.documentElement.scrollWidth-innerWidth,scrollW:b?view.scrollWidth-view.clientWidth:0,viewH:b?.height??0};
   });
   assert(geom.overflow<=1 && geom.scrollW<=1 && geom.viewH>70,key+' '+JSON.stringify(geom));
  };
  const go=async (key, selector)=>{
   if(selector)await p.locator(selector).tap();else await p.evaluate(name=>switchPage(name),key);
   await check(key);
  };
  for(const width of [320,390,430,1200]){
   await p.setViewportSize({width,height:width===320?667:844});
   await p.evaluate(w=>document.documentElement.style.setProperty('--safe-b',w<500?'34px':'0px'),width);
   for(const theme of ['light','dark']){
    await p.evaluate(t=>setTheme(t),theme);
    for(const key of Object.keys(menu)){await go(key);if(width===390&&theme==='dark')await p.screenshot({path:'artifacts/page-'+key+'.png'});}
   }
  }
  await p.setViewportSize({width:390,height:844});
  await go('txn','#nav-txn');
  const tape=await p.locator('#txn-kpi-in .metric-clock').evaluate(el=>{
   const row=el.getBoundingClientRect(), amount=el.closest('strong').getBoundingClientRect();
   const glyph=el.querySelector('.metric-clock-glyph');
   return {within:row.height<=amount.height+1,margin:getComputedStyle(glyph).marginBottom};
  });
  assert.deepEqual(tape,{within:true,margin:'0px'});
  await p.locator('#txn-search').fill('cà phê');await p.locator('#nav-txn').tap();
  assert.equal(await p.locator('#txn-search').inputValue(),'cà phê','reselecting the visible tab should keep its search');
  await go('month-report','#page-txn .report-open');
  await go('txn','#page-month-report .icon-btn');
  await go('monthly','#page-txn .fin-fixed-btn');
  await go('txn','#page-monthly .icon-btn');
  await go('report','#nav-report');
  for(const key of ['tool-loanbook','tool-interest','tool-saving-calc','tool-schedule','tool-analyze']){
    await go(key,'#page-report [onclick="switchPage(\''+key+'\')"]');await go('report','#page-'+key+' .icon-btn');
  }
  const aligned=await p.evaluate(()=>{switchPage('tool-analyze');const item=document.querySelector('.analyze-item');const [label,amount]=item.children;return amount.getBoundingClientRect().left-label.getBoundingClientRect().right;});
  assert(aligned>8,'analysis should have separate label/value columns');
  await go('settings','#nav-settings');await go('finance','#page-settings [onclick*="finance"]');
  await go('settings','#page-finance .icon-btn');
  await p.evaluate(()=>{
   window.__settingsMutations=[];
   const lists=['list-income','list-expense','list-td','list-tc','monthly-income','monthly-expense'];
   window.__settingsObs=new MutationObserver(records=>{window.__settingsMutations.push(...records.map(x=>x.target.id));});
   for(const id of lists)window.__settingsObs.observe(document.getElementById(id),{childList:true});
  });
  await go('home','#nav-home');await go('settings','#nav-settings');
  assert.deepEqual(await p.evaluate(()=>window.__settingsMutations),[],'Settings should not rebuild hidden records');
  const theme=p.getByRole('button',{name:'Màu sắc chủ đạo'});
  await p.getByRole('button',{name:'Tùy chọn tài khoản',exact:true}).tap();
  await theme.tap();await p.waitForSelector('#modal-theme.open');
  await p.locator('#modal-theme .mbtn-cancel').tap();
  await p.waitForSelector('#modal-theme',{state:'hidden'});
  await go('home','#nav-home');
  await p.locator('#page-home .notebook-add').tap();await p.waitForSelector('#modal-balance-note.open');
  await p.locator('#modal-balance-note .mbtn-cancel').tap();
  await p.waitForSelector('#modal-balance-note',{state:'hidden'});
  assert.deepEqual(errors,[]);
  console.log('PASS 13 wallet pages, four widths, both themes, real nested entry/return paths, search, and lightweight Settings.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
