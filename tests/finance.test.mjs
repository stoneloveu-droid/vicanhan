
import test from 'node:test';
import assert from 'node:assert/strict';
import {dueDate,plansForMonth,changePlan,monthSummary as summarize,mergeState,escapeHTML,localDate,accountBalances as balanceSummary,balanceEntries} from '../finance.js';
import {normalizeData} from '../data-schema.js';
import {isDebtActive} from '../finance.js';
const monthSummary=state=>summarize(normalizeData(state));
const recordedEntries=entries=>normalizeData({txns:{month:entries}}).txns.month;
import {tcScheduleTable,tcPaymentAtTerm,migrateRate} from '../calc.js';
test('notes and savings do not change cash flow; legacy paid debt is included once',()=>{
 const s={currentMonth:'2026-09',walletBase:100,income:[{amount:1000}],expense:[{amount:200}],savings:[{amount:800}],txns:{'2026-09':[{type:'out',amount:50}]},debts:[{id:'a',type:'td',monthly:300}],ticks:{}};
 const x=monthSummary(s);assert.equal(x.balanceTotal,100);assert.equal(x.net,-50);assert.equal(x.totalIn,0);assert.equal(x.totalOut,50);assert.equal(x.fixedIncome,1000);assert.equal(x.fixedExpense,200);assert.equal(x.savingTotal,800);
 s.ticks={'2026-09':{a:{amount:300}}};const y=monthSummary(s);assert.equal(y.balanceTotal,100);assert.equal(y.net,-350);assert.equal(y.paidDebt,300);
 s.debts=[];assert.equal(monthSummary(s).paidDebt,300);
});
test('latest note per named account is summed, not all history',()=>{
 const notes=[{id:'1',name:'VCB',kind:'bank',amount:500,date:'2026-09-01'},{id:'2',name:' vcb ',kind:'bank',amount:300,date:'2026-09-03'},{id:'3',name:'VCB',kind:'bank',amount:900,date:'2026-09-02'},{id:'4',name:'Ví',kind:'cash',amount:25,date:'2026-09-01'}];
 assert.equal(balanceSummary(notes,999).total,325);assert.equal(balanceSummary(notes).accounts.length,2);assert.equal(notes.length,4);
 assert.equal(balanceSummary([...notes,{id:'5',name:'VCB',kind:'bank',amount:0,date:'2026-09-03'}]).total,25);
});
test('legacy opening note is retained without inventing a date; deleted notes stay deleted',()=>{
 assert.equal(normalizeData({walletBase:100}).balanceNotes[0].date,'');assert.equal(balanceSummary(normalizeData({walletBase:100}).balanceNotes).total,100);assert.equal(balanceSummary([],100).total,0);assert.equal(balanceEntries(null,0).length,0);
});
test('old auto-generated savings transactions are kept but excluded until explicitly counted',()=>{
 const entries=[{id:'sv-txn-s1',isSaving:true,type:'out',amount:1000},{id:'manual',type:'out',amount:50},{id:'ordinary',isSaving:true,type:'out',amount:10}];
 assert.equal(recordedEntries(entries).length,2);const state={currentMonth:'2026-09',txns:{'2026-09':entries}};
 assert.equal(monthSummary(state).txnOut,60);assert.equal(entries.length,3);
 entries[0].isSaving=false;assert.equal(monthSummary(state).txnOut,1060);
});
test('monthly transactions are selected independently of notebook balances',()=>{
 const state={currentMonth:'2026-09',balanceNotes:[{id:'n',name:'Ví',kind:'cash',amount:100,date:'2026-08-01'}],txns:{'2026-08':[{type:'out',amount:80}],'2026-09':[{type:'in',amount:20}]}};
 assert.equal(monthSummary(state).net,20);assert.equal(monthSummary(state).balanceTotal,100);
 state.currentMonth='2026-08';assert.equal(monthSummary(state).net,-80);assert.equal(monthSummary(state).balanceTotal,100);
});
test('loan schedules repay exact principal including zero interest and final rounding',()=>{
 for(const method of ['fixed_principal','reducing_balance'])for(const rate of [0,4,12,24]){
 const rows=tcScheduleTable(10000001,rate,36,method);
 assert.equal(rows.reduce((s,r)=>s+r.principal,0),10000001);assert.equal(rows.at(-1).balance,0);assert(rows.every(r=>r.total>=0&&r.principal>=0&&r.interest>=0));
 }assert.equal(tcPaymentAtTerm(100,12,12,'fixed_principal',13).total,0);
});
test('yearly rates are never guessed to be monthly',()=>{const d={type:'tc',rate:4};migrateRate(d);assert.equal(d.rate,4);});
test('independent records merge across devices',()=>{
 const base={items:[{id:'a',amount:1}],ticks:{}},local={items:[{id:'a',amount:1},{id:'b',amount:2}],ticks:{}},remote={items:[{id:'a',amount:3}],ticks:{sep:{x:true}}};
 const out=mergeState(base,local,remote);assert.equal(out.items.length,2);assert.equal(out.items[0].amount,3);assert.equal(out.ticks.sep.x,true);
});
test('conflicting edits reject; deletes preserve unrelated records',()=>{
 assert.throws(()=>mergeState({x:1},{x:2},{x:3}));
 assert.deepEqual(mergeState([{id:'a'},{id:'b'}],[{id:'b'}],[{id:'a'},{id:'b'},{id:'c'}]),[{id:'b'},{id:'c'}]);
});
test('HTML is escaped and date uses local calendar',()=>{assert.equal(escapeHTML('<img onerror="x">'),'&lt;img onerror=&quot;x&quot;&gt;');assert.equal(localDate(new Date(2026,0,1,0,30)),'2026-01-01');});

test('account ledger carries balances across months and transfers preserve total',()=>{
 const notes=[{id:'cash',name:'Cash',kind:'cash',amount:200,date:'2026-08-01',includedTxnIds:[]},{id:'bank',name:'Bank',kind:'bank',amount:800,date:'2026-08-01',includedTxnIds:[]}];
 const txns={'2026-08':[{id:'a',date:'2026-08-02',type:'out',accountId:'cash',amount:50}],'2026-09':[{id:'b',date:'2026-09-02',type:'in',accountId:'bank',amount:100},{id:'c',date:'2026-09-03',type:'transfer',accountId:'bank',toAccountId:'cash',amount:200}]};
 const s=monthSummary({balanceNotes:notes,txns,currentMonth:'2026-09',today:'2026-09-20'});
 assert.equal(s.balanceTotal,1050);assert.equal(s.accounts.length,1);assert.equal(s.accounts[0].amount,1050);assert.equal(s.totalIn,100);assert.equal(s.totalOut,0);
 assert.equal(monthSummary({balanceNotes:notes,txns,currentMonth:'2026-08',today:'2026-09-20'}).balanceTotal,950);
});
test('paying a plan once releases its reserve; unreceived income is not spendable',()=>{
 const state={today:'2026-09-20',currentMonth:'2026-09',balanceNotes:[{id:'a',amount:1000,date:'2026-09-01',name:'Wallet'}],income:[{id:'salary',amount:9000}],expense:[{id:'rent',amount:700}],txns:{}};
 assert.equal(monthSummary(state).available,300);
 state.txns={'2026-09':[{id:'t',type:'out',accountId:'a',planId:'rent',amount:300,date:'2026-09-02'}]};
 let s=monthSummary(state);assert.equal(s.balanceTotal,700);assert.equal(s.remainingExpense,400);assert.equal(s.available,300);
 state.txns['2026-09'][0].amount=800;s=monthSummary(state);assert.equal(s.remainingExpense,0);assert.equal(s.available,200);
 state.txns['2026-09']=[];assert.equal(monthSummary(state).available,300);
});
test('reconciliation includes existing same-day transactions but applies later entries',()=>{
 const notes=[{id:'old',accountId:'a',name:'Wallet',amount:1000,date:'2026-09-01'},{id:'new',accountId:'a',name:'Wallet',amount:750,date:'2026-09-10',includedTxnIds:['paid']}];
 const txns={'2026-09':[{id:'paid',accountId:'a',amount:250,type:'out',date:'2026-09-10'},{id:'new',accountId:'a',amount:50,type:'out',date:'2026-09-10'}]};
 assert.equal(balanceSummary(notes,0,txns,'2026-09-10').total,700);
 txns['2026-09'][1].amount=100;assert.equal(balanceSummary(notes,0,txns,'2026-09-10').total,650);
 txns['2026-09'].pop();assert.equal(balanceSummary(notes,0,txns,'2026-09-10').total,750);
 assert.equal(balanceSummary(notes,0,txns,'2026-09-09').total,1000);
});
test('debt payment releases reserve while reducing the source balance once',()=>{
 const state={today:'2026-09-20',currentMonth:'2026-09',balanceNotes:[{id:'a',name:'Wallet',amount:1000,date:'2026-09-01'}],debts:[{id:'d',monthly:300,type:'td'}]};
 assert.equal(monthSummary(state).available,700);
 state.txns={'2026-09':[{id:'t',debtId:'d',accountId:'a',amount:300,type:'out',date:'2026-09-02'}]};state.ticks={'2026-09':{d:{txnId:'t',amount:300}}};
 const s=monthSummary(state);assert.equal(s.available,700);assert.equal(s.balanceTotal,700);assert.equal(s.totalOut,300);assert.equal(s.unpaidDebt,0);
});
test('future entries are excluded and overspending remains negative',()=>{
 const state={today:'2026-09-20',currentMonth:'2026-09',balanceNotes:[{id:'a',name:'Wallet',amount:100,date:'2026-09-01'}],expense:[{id:'e',amount:200}],txns:{'2026-09':[{id:'future',accountId:'a',type:'in',amount:1000,date:'2026-09-25'}]}};
 const s=monthSummary(state);assert.equal(s.available,-100);assert.equal(s.totalIn,0);assert.equal(s.balanceTotal,100);
});

test('debt ticks, forecast and actual expenses stay aligned without double counting',()=>{
 const state={currentMonth:'2026-09',today:'2026-09-24',income:[],expense:[],debts:[{id:'d',type:'td',monthly:300}],txns:{},ticks:{}};
 let s=monthSummary(state);assert.equal(s.plannedExpense,300);assert.equal(s.reserved,300);assert.equal(s.totalOut,0);
 state.ticks={'2026-09':{d:{amount:300}}};s=monthSummary(state);
 assert.equal(s.plannedExpense,300);assert.equal(s.reserved,0);assert.equal(s.paidPlanned,300);assert.equal(s.totalOut,300);
 state.txns={'2026-09':[{id:'t',type:'out',amount:300,debtId:'d',date:'2026-09-24'}]};
 s=monthSummary(state);assert.equal(s.totalOut,300);assert.equal(s.entries.filter(t=>t.debtId==='d').length,1);
 state.txns['2026-09'].push({id:'extra',type:'out',amount:50,date:'2026-09-24'});
 s=monthSummary(state);assert.equal(s.totalOut,350);assert.equal(s.reserved,0);assert.equal(s.paidPlanned,300);
});
test('linked debt plans are not reserved twice; unrelated living costs remain due',()=>{
 const state={currentMonth:'2026-09',today:'2026-09-24',debts:[{id:'d',type:'td',monthly:300}],expense:[{id:'mirror',debtId:'d',amount:300},{id:'rent',amount:200}],txns:{},ticks:{}};
 assert.equal(monthSummary(state).reserved,500);
 state.ticks={'2026-09':{d:{amount:300}}};
 const s=monthSummary(state);assert.equal(s.reserved,200);assert.equal(s.plannedExpense,500);assert.equal(s.paidPlanned,300);
 state.txns={'2026-09':[{id:'paid',type:'out',planId:'rent',amount:200,date:'2026-09-24'}]};
 assert.equal(monthSummary(state).reserved,0);assert.equal(monthSummary(state).totalOut,500);
});
test('recurring changes start in the selected month, retain history and repeat next month',()=>{
 let state={income:[],expense:[{id:'rent',name:'Rent',amount:200}],monthlyPlans:{},recurringPlans:{}};
 state={...state,...changePlan(state,'2026-09','expense',{id:'rent',name:'Rent',amount:250},'recurring')};
 assert.equal(plansForMonth(state,'2026-08').expense[0].amount,200);
 assert.equal(plansForMonth(state,'2026-09').expense[0].amount,250);
 assert.equal(plansForMonth(state,'2026-10').expense[0].amount,250);
 state={...state,...changePlan(state,'2026-10','expense',{id:'trip',name:'Trip',amount:100},'month')};
 assert.equal(plansForMonth(state,'2026-10').expense.length,2);
 assert.equal(plansForMonth(state,'2026-11').expense.length,1);
 state={...state,...changePlan(state,'2026-11','expense',{id:'rent'},'recurring',true)};
 assert.equal(plansForMonth(state,'2026-10').expense.length,2);
 assert.equal(plansForMonth(state,'2026-11').expense.length,0);
 assert.equal(plansForMonth(state,'2026-12').expense.length,0);
});
test('legacy monthly overrides are preserved and recurring additions update the selected month',()=>{
 let state={income:[],expense:[{id:'rent',name:'Rent',amount:200}],monthlyPlans:{'2026-09':{income:[],expense:[{id:'rent',name:'Rent',amount:220}]}},recurringPlans:{}};
 state={...state,...changePlan(state,'2026-09','income',{id:'salary',name:'Salary',amount:1000},'recurring')};
 assert.equal(plansForMonth(state,'2026-09').expense[0].amount,220);
 assert.equal(plansForMonth(state,'2026-10').expense[0].amount,200);
 assert.equal(plansForMonth(state,'2026-10').income[0].amount,1000);
});

test('month-only overrides do not block unrelated recurring additions or later edits',()=>{
 let state={income:[],expense:[{id:'rent',amount:200}],monthlyPlans:{},recurringPlans:{}};
 state={...state,...changePlan(state,'2026-10','expense',{id:'trip',amount:100},'month')};
 state={...state,...changePlan(state,'2026-09','expense',{id:'internet',amount:30},'recurring')};
 assert.deepEqual(plansForMonth(state,'2026-10').expense.map(x=>x.id).sort(),['internet','rent','trip']);
 state={...state,...changePlan(state,'2026-09','expense',{id:'rent',amount:250},'recurring')};
 assert.equal(plansForMonth(state,'2026-10').expense.find(x=>x.id==='rent').amount,250);
});
test('recurring edits flow through unrelated future versions, preserving explicit future edits',()=>{
 let state={income:[],expense:[{id:'rent',amount:200}],monthlyPlans:{},recurringPlans:{}};
 state={...state,...changePlan(state,'2026-10','income',{id:'salary',amount:1000},'recurring')};
 state={...state,...changePlan(state,'2026-11','expense',{id:'rent',amount:300},'recurring')};
 state={...state,...changePlan(state,'2026-09','expense',{id:'rent',amount:250},'recurring')};
 assert.equal(plansForMonth(state,'2026-10').expense[0].amount,250);
 assert.equal(plansForMonth(state,'2026-11').expense[0].amount,300);
 assert.equal(plansForMonth(state,'2026-10').income[0].amount,1000);
});

test('deleting a debt does not resurrect its linked recurring expense',()=>{
 const state={currentMonth:'2026-09',today:'2026-09-24',debts:[],expense:[{id:'p',debtId:'deleted',amount:300}]};
 assert.equal(monthSummary(state).reserved,0);assert.equal(monthSummary(state).plannedExpense,0);
});
test('due dates clamp to the last day of the selected month',()=>{
 assert.equal(dueDate('2026-02',31),'2026-02-28');
 assert.equal(dueDate('2028-02',31),'2028-02-29');
 assert.equal(dueDate('2026-10',15),'2026-10-15');
});

test('undo payment ignores Firestore map key ordering but preserves real conflicts',()=>{
 const payment={amount:650000,principal:0,interest:0,previousTerm:0,advanced:false,date:'2026-09-24',txnId:'t-paid'};
 const entry={id:'t-paid',name:'Trả nợ',amount:650000,type:'out',date:'2026-09-24',accountId:'cash'};
 const sortMaps=value=>Array.isArray(value)?value.map(sortMaps):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,sortMaps(value[key])])):value;
 const base={ticks:{'2026-09':{card:payment}},txns:{'2026-09':[entry]}};
 const local={ticks:{'2026-09':{}},txns:{'2026-09':[]}};
 const remote=sortMaps(base);
 assert.deepEqual(mergeState(base,local,remote),local);
 const changed=structuredClone(remote);changed.txns['2026-09'][0].amount=700000;
 assert.throws(()=>mergeState(base,local,changed));
 const retick=structuredClone(base);retick.ticks['2026-09'].card.txnId='t-new';retick.txns['2026-09'][0].id='t-new';
 assert.deepEqual(mergeState(base,retick,remote),retick);
});

test('normalization preserves balances, notes and payment totals and is idempotent',()=>{
 const raw={walletBase:1000,debts:[{id:'card',name:'Thẻ',type:'td',monthly:100}],ticks:{'2026-09':{card:{amount:100}}},txns:{'2026-09':[{id:'sv-txn-s',isSaving:true,type:'out',amount:200,name:'Quỹ'},{id:'other',type:'out',amount:50}]},savings:[{id:'s',amount:200,name:'Quỹ'}]};
 const before=structuredClone(raw),data=normalizeData(raw);
 assert.deepEqual(raw,before);
 assert.deepEqual(normalizeData(data),data);
 const s=summarize({...data,currentMonth:'2026-09',today:'2026-09-25'});
 assert.equal(s.balanceTotal,1000);assert.equal(s.totalOut,150);assert.equal(s.reserved,0);
 assert.equal(data.savings.length,1);assert.equal(data.txns['2026-09'].length,2);
 assert.equal(data.txns['2026-09'].find(t=>t.debtId==='card').accountId,'');
});
test('duplicate debt plans are linked once while unrelated costs remain payable',()=>{
 const raw={currentMonth:'2026-09',today:'2026-09-25',debts:[{id:'card',name:'Thẻ A',type:'td',monthly:100}],expense:[{id:'copy',name:'Thẻ A',amount:100},{id:'rent',name:'Tiền nhà',amount:200}],ticks:{},txns:{}};
 const data=normalizeData(raw);
 assert.equal(data.expense[0].debtId,'card');assert.equal(summarize(data).reserved,300);
 data.ticks={'2026-09':{card:{amount:100}}};
 assert.equal(summarize(normalizeData(data)).reserved,200);
 data.txns={'2026-09':[{id:'rent-paid',type:'out',planId:'rent',amount:200}]};
 assert.equal(summarize(normalizeData(data)).reserved,0);
 const ambiguous=normalizeData({...raw,debts:[raw.debts[0],{...raw.debts[0],id:'other'}]});
 assert.equal(ambiguous.expense[0].debtId,undefined);
});
test('stopping and resuming a debt preserves past forecasts and paid history',()=>{
 const d={id:'d',type:'td',monthly:100,activity:{'2026-09':false,'2026-11':true}};
 assert(isDebtActive(d,'2026-08'));assert(!isDebtActive(d,'2026-10'));assert(isDebtActive(d,'2026-11'));
 const state={debts:[d],txns:{},ticks:{'2026-09':{d:{amount:100}}},today:'2026-12-01'};
 assert.equal(monthSummary({...state,currentMonth:'2026-08'}).reserved,100);
 const paid=monthSummary({...state,currentMonth:'2026-09'});assert.equal(paid.reserved,0);assert.equal(paid.totalOut,100);
 assert.equal(monthSummary({...state,currentMonth:'2026-10'}).reserved,0);
 assert.equal(monthSummary({...state,currentMonth:'2026-11'}).reserved,100);
});

test('main balance preserves combined history and reconciles only once',async()=>{
 const {balanceSummary:main}=await import('../finance.js');
 const notes=[{id:'cash',name:'Cash',kind:'cash',amount:200,date:'2026-08-01',includedTxnIds:[]},{id:'bank',name:'Bank',kind:'bank',amount:800,date:'2026-08-01',includedTxnIds:[]}];
 const txns={'2026-08':[{id:'a',type:'out',accountId:'cash',amount:50,date:'2026-08-02'}],'2026-09':[{id:'b',type:'in',accountId:'main',amount:100,date:'2026-09-01'}]};
 assert.equal(main(notes,0,txns,'2026-08-31').total,950);
 assert.equal(main(notes,0,txns,'2026-09-01').total,1050);
 notes.push({id:'check',accountId:'main',amount:1500,date:'2026-09-02',includedTxnIds:['a','b']});
 txns['2026-09'].push({id:'c',type:'out',accountId:'main',amount:50,date:'2026-09-02'});
 assert.equal(main(notes,0,txns,'2026-09-02').total,1450);
 assert.equal(main(notes,0,txns,'2026-08-31').total,950);
 assert.equal(main([],0,{'2026-09':[{id:'x',type:'out',accountId:'main',amount:100,date:'2026-09-01'}]},'2026-09-02').total,-100);
});
test('explicit recurring start month leaves preceding months unchanged',()=>{
 let state={income:[],expense:[],recurringPlans:{},monthlyPlans:{}};
 for(const mode of ['income','expense'])state={...state,...changePlan(state,'2026-11',mode,{id:mode,name:mode,amount:100,startMonth:'2026-11'},'recurring')};
 assert.equal(plansForMonth(state,'2026-10').income.length,0);
 assert.equal(plansForMonth(state,'2026-10').expense.length,0);
 assert.equal(plansForMonth(state,'2026-11').income[0].startMonth,'2026-11');
 assert.equal(plansForMonth(state,'2027-01').expense[0].amount,100);
});

test('monthly budget is independent of wallet and payments never deduct a plan twice',()=>{
 const state={currentMonth:'2026-09',today:'2026-09-30',income:[{id:'salary',amount:1000}],expense:[{id:'rent',amount:300}],balanceNotes:[{id:'main',accountId:'main',amount:5000,date:'2026-09-01',includedTxnIds:[]}],txns:{'2026-09':[]}};
 assert.equal(monthSummary(state).monthlyBudget,700);
 state.txns['2026-09'].push({id:'paid',accountId:'main',type:'out',amount:300,planId:'rent',date:'2026-09-02'});
 assert.equal(monthSummary(state).monthlyBudget,700);assert.equal(monthSummary(state).balanceTotal,4700);
 state.txns['2026-09'].push({id:'extra',accountId:'main',type:'out',amount:50,date:'2026-09-03'});
 assert.equal(monthSummary(state).monthlyBudget,650);
 assert.equal(monthSummary({...state,balanceNotes:[]}).monthlyBudget,650);
 assert.equal(monthSummary({...state,currentMonth:'2026-10',today:'2026-10-01'}).monthlyBudget,700);
});
test('scheduled catch-up is idempotent, advances loans, clamps dates and honors overrides',async()=>{
 const {applySchedule,scheduleKey}=await import('../schedule.js');
 const s={automation:{enabled:true,fromMonth:'2026-01',skips:{}},income:[{id:'salary',name:'Lương',amount:1000,payDay:1}],expense:[{id:'rent',name:'Nhà',amount:100,payDay:31}],debts:[{id:'loan',name:'Vay',type:'tc',principal:300,rate:0,totalTerm:3,curTerm:0,payDay:31}],txns:{},ticks:{}};
 const result=applySchedule(s,'2026-03-15');
 assert.equal(result.debts[0].curTerm,2);
 assert.equal(result.txns['2026-02'].find(t=>t.planId==='rent').date,'2026-02-28');
 assert.equal(result.txns['2026-03'].filter(t=>t.type==='out').length,0);
 assert.deepEqual(applySchedule(result,'2026-03-15'),result);
 assert.equal(s.debts[0].curTerm,0);
 const done=applySchedule(result,'2026-04-30');
 assert.equal(done.debts[0].curTerm,3);assert(done.debts[0].settled);assert(!done.ticks['2026-04'].loan);
 const skipped=structuredClone(s);skipped.automation.skips[scheduleKey('2026-01','debt','loan')]=true;
 const skippedResult=applySchedule(skipped,'2026-01-31');assert(!skippedResult.ticks['2026-01'].loan);assert.equal(skippedResult.debts[0].curTerm,0);
 const partial=structuredClone(s);partial.txns={'2026-01':[{id:'manual',type:'out',planId:'rent',amount:40,date:'2026-01-01'}]};
 const p=applySchedule(partial,'2026-01-31');assert.equal(p.txns['2026-01'].find(t=>t.scheduleKey===scheduleKey('2026-01','expense','rent')).amount,60);
 assert.deepEqual(applySchedule({...s,automation:{enabled:false}},'2026-03-31'),{...s,automation:{enabled:false}});
});

test('debt history fills before automation without charging previously paid terms again',async()=>{
 const {applySchedule}=await import('../schedule.js');
 const input={automation:{enabled:true,fromMonth:'2026-04',skips:{}},debts:[{id:'a',name:'Vay',type:'tc',principal:600,rate:0,totalTerm:6,curTerm:2,startMonth:'2026-01',payDay:30}],income:[],expense:[],ticks:{},txns:{}};
 const result=applySchedule(input,'2026-04-01');
 assert.equal(result.debts[0].curTerm,3);
 assert.deepEqual(Object.keys(result.ticks).filter(m=>result.ticks[m].a),['2026-01','2026-02','2026-03']);
 assert.equal(result.txns['2026-01'][0].accountId,'');
 assert.equal(result.txns['2026-03'][0].accountId,'main');
 assert.deepEqual(applySchedule(result,'2026-04-01'),result);
 assert.equal(input.debts[0].curTerm,2);
});
test('past and current debt overrides persist, unskipped paid-off history is retained',async()=>{
 const {applySchedule,scheduleKey}=await import('../schedule.js');
 const input={automation:{enabled:true,fromMonth:'2026-01',skips:{[scheduleKey('2026-01','debt','a')]:true,[scheduleKey('2026-02','debt','a')]:true}},debts:[{id:'a',name:'Vay',type:'tc',principal:300,rate:0,totalTerm:3,curTerm:0,payDay:1}],income:[],expense:[],ticks:{},txns:{}};
 const result=applySchedule(input,'2026-02-15');assert(!result.ticks['2026-01'].a);assert(!result.ticks['2026-02'].a);assert.equal(result.debts[0].curTerm,0);
 const settled=applySchedule({...input,automation:{enabled:true,fromMonth:'2026-04',skips:{}},debts:[{...input.debts[0],startMonth:'2026-01',curTerm:3,settled:true}]},'2026-04-15');
 assert.equal(settled.debts[0].curTerm,3);assert.equal(Object.values(settled.ticks).filter(m=>m.a).length,3);assert.deepEqual(applySchedule(settled,'2026-04-15'),settled);
});

test('backfilled amounts are estimates and later rate edits preserve recorded history',async()=>{
 const {applySchedule}=await import('../schedule.js');
 const s={automation:{enabled:true,fromMonth:'2026-04',skips:{}},debts:[{id:'a',name:'Vay',type:'tc',principal:600,rate:12,totalTerm:6,curTerm:3,startMonth:'2026-01',payDay:30}],income:[],expense:[],ticks:{},txns:{}};
 const filled=applySchedule(s,'2026-04-01');assert(filled.txns['2026-01'][0].estimated);assert(filled.ticks['2026-01'].a.estimated);
 const edited=structuredClone(filled);edited.debts[0].rate=24;
 const result=applySchedule(edited,'2026-04-01');assert.deepEqual(result.txns,filled.txns);assert.deepEqual(result.ticks,filled.ticks);assert.equal(result.debts[0].curTerm,3);
});
