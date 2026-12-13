import test from 'node:test';
import assert from 'node:assert/strict';
import { assertPlanLedger,changeCardPlan,installmentRows,projectCardPlans,proposeCardPlan,canCancelCardPlan } from '../card-math.js';
import { applySchedule } from '../schedule.js';
import { readBackup,writeBackup } from '../backup.js';
import { monthSummary } from '../finance.js';
import { normalizeData } from '../data-schema.js';

const today='2027-01-13';
const terms={months:3,firstDate:'2027-01-31',day:31,principal:12000001,monthlyPayment:4066667};
const action={kind:'start',terms,planId:'plan-1'};
const rec=(term,txnId='t-'+term)=>({kind:'record',planId:'plan-1',term,txnId});
const undo=txnId=>({kind:'undo',planId:'plan-1',txnId});
const original={debts:[{id:'card',type:'td',name:'Thẻ',used:12000001,limit:20000000,payDay:25,monthly:250000}],
  ticks:{'2026-12':{card:{txnId:'old',date:'2026-12-25',amount:250000}}},txns:{'2026-12':[
    {id:'old',name:'Trả nợ',date:'2026-12-25',amount:250000,debtId:'card',accountId:'main',type:'out'}]},
  income:[],expense:[],savings:[],loanBook:[],balanceNotes:[{id:'balance',name:'Ví',accountId:'main',date:'2027-01-12',amount:20000000}],
  walletBase:0,lastAutoMonth:'',automation:{enabled:true,fromMonth:'2027-01',skips:{}},monthlyPlans:{},recurringPlans:{}};
const start=()=>changeCardPlan(original,'card',action,today);
const summary=(s,currentMonth,asOf=today)=>monthSummary({...s,currentMonth,today:asOf});

test('Xác nhận không động đến tiền, tháng cũ hoặc tự tạo ghi chi ngay cả khi qua hạn',()=>{
  const s=start();
  assert.deepEqual(s.txns,original.txns);assert.deepEqual(s.ticks,original.ticks);
  assert.equal(summary(s,'2027-01').balanceTotal,20000000);
  assert.equal(summary(s,'2027-01').reserved,4066667);
  assert.equal(summary(s,'2027-03').reserved,4066667);
  assert.equal(summary(s,'2027-04').reserved,0);
  assert.equal(summary(s,'2026-12').paidDebt,250000);
  for(const after of ['2027-01-25','2027-02-28','2027-04-01']){
    const result=applySchedule(s,after);
    assert.deepEqual(Object.values(result.txns).flat(),Object.values(original.txns).flat());
    assert.deepEqual(result.ticks['2026-12'],original.ticks['2026-12']);
  }
  const backfill=applySchedule({...s,automation:{...s.automation,fromMonth:'2027-05'}},'2027-06-01');
  assert.deepEqual(Object.values(backfill.txns).flat(),Object.values(original.txns).flat());
  assert.deepEqual(changeCardPlan(s,'card',{kind:'cancel',planId:'plan-1'},today),original);
});
test('Chia đều gốc, kỳ trả cố định, tổng phí đúng đến đồng cả khi sát gốc',()=>{
  for(let months=1;months<=60;months++)for(const principal of [months,6000000,12000001,months*42001+months-1]){
    for(const monthlyPayment of [Math.ceil(principal/months),Math.ceil(principal/months)+80001]){
      const {rows,plan}=proposeCardPlan(original,'card',{...terms,principal,months,monthlyPayment},today,'plan');
      const total=monthlyPayment*months;
      assert.equal(plan.version,2);assert.equal(plan.totalFee,total-principal);
      for(const [key,value] of [['principal',principal],['fee',total-principal],['amount',total]])
        assert.equal(rows.reduce((n,r)=>n+r[key],0),value);
      assert(rows.every(r=>r.principal<=monthlyPayment&&r.fee>=0&&r.amount===monthlyPayment));
      assert.equal(rows.at(-1).left,0);
      if(months>=3)assert.deepEqual(rows.slice(0,3).map(r=>r.date),['2027-01-31','2027-02-28','2027-03-31']);
    }
  }
  assert.equal(installmentRows({...start().debts[0].installment,firstDate:'2028-01-31'})[1].date,'2028-02-29');
  for(const fields of [{months:61},{months:0},{months:1.5},{firstDate:'2027-02-29'},{firstDate:'2026-12-31'},
    {monthlyPayment:null},{monthlyPayment:NaN},{monthlyPayment:undefined},{monthlyPayment:0},{monthlyPayment:-1},
    {monthlyPayment:4000000},{monthlyPayment:4000001.5},{monthlyPayment:Number.MAX_SAFE_INTEGER},
    {principal:0},{principal:NaN},{principal:-1},{principal:12000002},{principal:1234.5}])
    assert.throws(()=>proposeCardPlan(original,'card',{...terms,...fields},today,'plan'));
});
test('Chi đúng lần xác nhận, không giảm gốc hai lần, hoàn tác chỉ bản ghi gần nhất',()=>{
  const s=start();
  assert.throws(()=>changeCardPlan(s,'card',rec(1),today));
  const first=changeCardPlan(s,'card',rec(1),'2027-01-31');
  assert.equal(summary(first,'2027-01','2027-01-31').paidDebt,4066667);
  assert.equal(summary(first,'2027-01','2027-01-31').reserved,0);
  assert.equal(summary(first,'2027-01','2027-01-31').balanceTotal,15933333);
  assert.equal(first.debts[0].used,8000001);
  assert.deepEqual(first.balanceNotes,original.balanceNotes);
  assert.throws(()=>changeCardPlan(first,'card',rec(1),'2027-01-31'));
  assert.throws(()=>changeCardPlan(first,'card',{kind:'cancel',planId:'plan-1'},today));
  const reversed=changeCardPlan(first,'card',undo('t-1'),'2027-01-31');
  assert.equal(reversed.debts[0].used,12000001);
  assert.equal(summary(reversed,'2027-01','2027-01-31').reserved,4066667);
  assert.equal(applySchedule(reversed,'2027-02-01').txns['2027-01'].length,0);
  assert.throws(()=>changeCardPlan(first,'card',undo('old'),'2027-01-31'));
  const second=changeCardPlan(first,'card',rec(2),'2027-03-02');
  const final=changeCardPlan(second,'card',rec(3),'2027-03-31');
  assert.equal(final.debts[0].used,0);
  assert.equal(final.txns['2027-03'].length,2);
  assert.equal(summary(final,'2027-03','2027-03-31').balanceTotal,7799999);
  assert.equal(summary(final,'2027-03','2027-03-31').reserved,0);
  assert.equal(summary(final,'2027-01','2027-03-31').debtLeft,8000001);
  assert.equal(projectCardPlans(final.debts,final.ticks,'2027-02').marks.card.date,'2027-03-02');
  assert.throws(()=>changeCardPlan(final,'card',undo('t-2'),'2027-03-31'));
  assert.throws(()=>changeCardPlan(final,'card',rec(4),'2027-04-30'));
  assert.deepEqual(normalizeData(final).txns,final.txns);
  assertPlanLedger(readBackup(writeBackup(final),'2027-04-01'));
  assert.deepEqual(final.txns['2026-12'],original.txns['2026-12']);
});
test('Chặn lịch trùng, kỳ cũ đã ghi, ghi sai số tiền hoặc bản sao không khớp',()=>{
  const s=start();assert.throws(()=>changeCardPlan(s,'card',action,today));
  const paid=applySchedule(original,'2027-01-26');
  assert.throws(()=>changeCardPlan(paid,'card',action,'2027-01-26'));
  const delayed=changeCardPlan(paid,'card',{...action,terms:{...terms,firstDate:'2027-02-28'}},'2027-01-26');
  assert.equal(summary(delayed,'2027-01','2027-01-26').paidDebt,250000);
  assert.equal(summary(delayed,'2027-02','2027-02-01').reserved,4066667);
  assert.equal(installmentRows(delayed.debts[0].installment)[1].date,'2027-03-31');
  assert.deepEqual(delayed.txns,paid.txns);
  for(const edit of [x=>x.debts[0].used++,x=>x.debts[0].installment.version++,
      x=>x.txns['2027-01'][0].amount++,x=>x.txns['2027-01'][0].accountId='',x=>x.debts[0].installment.receipts.pop()]){
    const corrupt=changeCardPlan(s,'card',rec(1),'2027-01-31');edit(corrupt);
    assert.throws(()=>readBackup(writeBackup(corrupt),'2027-02-01'));
  }
});

test('Chỉ hủy lịch chưa có bút toán khi khôi phục không tự tạo khoản chi cũ',()=>{
  const s=start();
  assert(canCancelCardPlan(s,s.debts[0],'2027-01-18'));
  assert(!canCancelCardPlan(s,s.debts[0],'2027-01-25'));
  assert(!canCancelCardPlan(s,s.debts[0],'2027-02-01'));
  assert.throws(()=>changeCardPlan(s,'card',{kind:'cancel',planId:'plan-1'},'2027-01-26'));
  assert.throws(()=>changeCardPlan(original,'card',action,'2027-01-26'));
});
test('Hai thẻ độc lập; khi hết gốc không khôi phục d.debt cũ hoặc ghi hai lần',()=>{
  const s=structuredClone(original);s.debts[0].debt=s.debts[0].used;
  s.debts.push({...s.debts[0],id:'other'});
  const plan=changeCardPlan(s,'card',{...action,terms:{...terms,months:1,monthlyPayment:12200003}},today);
  const recorded=changeCardPlan(plan,'card',rec(1),'2027-01-31');
  const result=applySchedule(normalizeData(recorded),'2027-04-30');
  const tx=Object.values(result.txns).flat();
  assert.equal(result.debts[0].used,0);
  assert.equal(tx.filter(t=>t.debtId==='other').length,4);
  assert.equal(tx.filter(t=>t.debtId==='card'&&t.date>=today).length,1);
  assertPlanLedger(result);
});
test('Đối chiếu cùng ngày trước khi ghi trừ tiền một lần, sau khi ghi chặn hoàn tác mù',()=>{
  const s=start();s.balanceNotes[0].date='2027-01-31';
  const logged=changeCardPlan(s,'card',rec(1),'2027-01-31');
  assert.equal(summary(logged,'2027-01','2027-01-31').balanceTotal,15933333);
  logged.balanceNotes[0].includedTxnIds.push('t-1');
  assert.throws(()=>changeCardPlan(logged,'card',undo('t-1'),'2027-01-31'));
});

test('Lịch v1 đã lưu không đổi cách chia số lẻ, giữ nguyên bút toán khi đọc và ghi thêm',()=>{
  const state=structuredClone(original),d=state.debts[0];
  d.monthly=0;d.payDay=31;
  d.installment={version:1,id:'plan-1',createdDate:today,principal:12000001,months:3,
    firstDate:'2027-01-31',day:31,totalFee:200002,previousMonthly:250000,previousDay:25,receipts:[]};
  const rows=installmentRows(d.installment);
  assert.deepEqual(rows.map(r=>r.amount),[4066667,4066667,4066669]);
  const first=changeCardPlan(state,'card',rec(1),'2027-01-31');
  const restored=readBackup(writeBackup(first),'2027-02-01');
  assert.deepEqual(restored.debts[0],first.debts[0]);
  assert.deepEqual(restored.txns['2027-01'],first.txns['2027-01']);
  const second=changeCardPlan(restored,'card',rec(2),'2027-02-28');
  const final=changeCardPlan(second,'card',rec(3),'2027-03-31');
  assert.equal(final.debts[0].used,0);assert.equal(final.txns['2027-03'][0].amount,4066669);
  assert.deepEqual(final.txns['2026-12'],original.txns['2026-12']);
});

test('Trả góp một phần chỉ giảm gốc trong lịch, không xóa hoặc tính phí cũ trên phần còn lại',()=>{
  const base=structuredClone(original);base.debts[0].used=10000000;
  const partial={...action,terms:{...terms,months:6,principal:6000000,monthlyPayment:1100000}};
  let s=changeCardPlan(base,'card',partial,today);
  const p=s.debts[0].installment;
  assert.deepEqual([p.originalBalance,p.outsidePrincipal,p.totalFee],[10000000,4000000,600000]);
  assert.equal(summary(s,'2027-01').reserved,1100000);
  assert.equal(summary(s,'2026-12').debtLeft,10000000);
  assert.equal(summary(s,'2026-12').paidDebt,250000);
  assert.deepEqual(changeCardPlan(s,'card',{kind:'cancel',planId:p.id},today),base);
  for(const [i,row] of installmentRows(p).entries()){
    const before=s;
    s=changeCardPlan(s,'card',rec(i+1),row.date);
    assert.equal(s.debts[0].used,10000000-(i+1)*1000000);
    assert.equal(s.debts[0].installment.outsidePrincipal,4000000);
    const undone=changeCardPlan(s,'card',undo('t-'+(i+1)),row.date);
    assert.deepEqual(undone.debts,before.debts);
    const restored=readBackup(writeBackup(s),row.date);
    assert.deepEqual(restored.debts,s.debts);
    assert.equal(Object.values(restored.txns).flat().filter(t=>t.installmentId).length,i+1);
  }
  assert.equal(summary(s,'2027-01','2027-06-30').debtLeft,9000000);
  assert.equal(summary(s,'2027-07','2027-07-01').debtLeft,4000000);
  assert.equal(summary(s,'2027-07','2027-07-01').reserved,0);
  assert.equal(projectCardPlans(s.debts,s.ticks,'2027-07').managed[0].settled,false);
  for(const key of ['outsidePrincipal','originalBalance','monthlyPayment','principal','totalFee']){
    const invalid=structuredClone(s);invalid.debts[0].installment[key]++;
    assert.throws(()=>readBackup(writeBackup(invalid),'2027-07-01'));
  }
});
