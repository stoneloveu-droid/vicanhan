import test from 'node:test';
import assert from 'node:assert/strict';
import { applySchedule } from '../schedule.js';
import { monthSummary } from '../finance.js';
import { readBackup,writeBackup } from '../backup.js';

const today='2026-12-13';
const sample=()=>({
  debts:[{id:'loan',name:'Khoản vay',type:'tc',principal:12000000,rate:0,totalTerm:12,
    curTerm:0,startMonth:'2026-12',payDay:5,disburseDate:'2026-12-10'}],
  txns:{},ticks:{},income:[],expense:[],savings:[],loanBook:[],walletBase:0,lastAutoMonth:'',
  monthlyPlans:{},recurringPlans:{},automation:{enabled:true,fromMonth:'2026-12',skips:{}},
  balanceNotes:[{id:'b',name:'Số dư',accountId:'main',date:'2026-09-01',amount:5000000,includedTxnIds:[]}]
});

test('Loan disbursed on Dec 10 cannot generate a payment or reserve dated Dec 5',()=>{
  const s=applySchedule(sample(),today);
  const summary=monthSummary({...s,today});
  assert.equal(s.debts[0].curTerm,0);
  assert.equal(summary.balanceTotal,5000000);
  assert.equal(summary.debtLeft,12000000);
  assert.equal(summary.unpaidDebt,0);
  assert.deepEqual(s.txns['2026-12'],[]);
  const first=applySchedule(s,'2027-01-05');
  assert.equal(first.debts[0].curTerm,1);
  assert.equal(first.txns['2027-01'][0].date,'2027-01-05');
  assert.equal(monthSummary({...first,today:'2027-01-05'}).balanceTotal,4000000);
  assert.deepEqual(applySchedule(first,'2027-01-05'),first);
});

test('Backfill uses full disbursement date and does not charge credited periods',()=>{
  const input=sample();
  Object.assign(input.debts[0],{disburseDate:'2026-09-30',payDay:25,curTerm:2});
  const s=applySchedule(input,today);
  assert.deepEqual(Object.values(s.txns).flat().map(t=>t.date),['2026-10-25','2026-11-25']);
  assert.equal(s.debts[0].curTerm,2);
  assert.equal(monthSummary({...s,today}).balanceTotal,5000000);
});

test('Versioned and full legacy exports restore the same ledger, including paid debt',()=>{
  const s=applySchedule(sample(),'2027-01-06');
  assert.deepEqual(readBackup(writeBackup(s),'2027-01-06'),s);
  assert.deepEqual(readBackup(JSON.stringify(s),'2027-01-06'),s);
});

test('Incomplete, unsupported, malformed or ambiguous snapshots are rejected',()=>{
  for(const bad of ['{','{}','[]','null'])assert.throws(()=>readBackup(bad,today));
  for(const mutate of [
    s=>s.backupVersion=2,s=>delete s.txns,s=>s.balanceNotes[0].amount='100',
    s=>s.ticks['not-a-month']={},s=>s.debts[0].disburseDate='2026-02-31',
    s=>s.debts.push(s.debts[0]),s=>s.txns['2026-11']=[{id:'t',name:'A',date:today,type:'out',amount:5000}],
    s=>s.txns['2026-12']=[{id:'t',name:'A',date:today,type:'out',amount:-1}],
    s=>s.ticks['2026-12']={loan:{txnId:'missing',amount:2000}},
  ]){
    const s=sample();mutate(s);
    assert.throws(()=>readBackup(JSON.stringify(s),today));
  }
});

test('A Dec undo stays undone in Jan; the next due payment is still scheduled once',()=>{
  const s=sample();
  Object.assign(s.debts[0],{disburseDate:'2026-12-01',settled:false});
  s.automation.skips['2026-12|debt|loan']=true;
  const jan=applySchedule(s,'2027-01-01');
  assert.equal(jan.ticks['2026-12']?.loan,undefined);
  assert.deepEqual(jan.txns['2026-12']??[],[]);
  assert.equal(jan.debts[0].curTerm,0);
  assert.equal(monthSummary({...jan,today:'2027-01-01'}).balanceTotal,5000000);
  const next=applySchedule(jan,'2027-01-05');
  assert.equal(next.debts[0].curTerm,1);
  assert.equal(next.ticks['2027-01'].loan.previousTerm,0);
  assert.deepEqual(Object.values(next.txns).flat().map(t=>t.date),['2027-01-05']);
  assert.equal(monthSummary({...next,today:'2027-01-05'}).balanceTotal,4000000);
  assert.deepEqual(applySchedule(next,'2027-01-05'),next);
});

test('Historical backfill skips an undone month without consuming a credited term',()=>{
  const s=sample();
  Object.assign(s.debts[0],{disburseDate:'2026-10-10',payDay:25,curTerm:1});
  s.automation.skips['2026-10|debt|loan']=true;
  const history=applySchedule(s,today);
  assert.equal(history.ticks['2026-10']?.loan,undefined);
  assert.deepEqual(history.txns['2026-10']??[],[]);
  assert.equal(history.ticks['2026-11'].loan.previousTerm,0);
  assert.equal(history.txns['2026-11'][0].accountId,'');
  assert.equal(history.debts[0].curTerm,1);
  assert.equal(monthSummary({...history,today}).balanceTotal,5000000);
  assert.deepEqual(readBackup(writeBackup(history),today),history);
});

test('A skip is scoped to one debt and month; manual postings and historical ledgers survive',()=>{
  const s=sample();
  s.debts=[{id:'a',type:'td',name:'A',payDay:25,monthly:100000,startMonth:'2026-10'},
    {id:'b',type:'td',name:'B',payDay:25,monthly:200000,startMonth:'2026-10'}];
  s.automation.skips={'2026-10|debt|a':true,'2026-11|debt|a':true,'2026-12|debt|a':true};
  const manual={id:'manual',name:'Trả thủ công',type:'out',debtId:'a',amount:100000,date:'2026-11-22',accountId:'main'};
  const mark={txnId:manual.id,date:manual.date,amount:manual.amount,advanced:false};
  s.txns['2026-11']=[manual];
  s.ticks['2026-11']={a:mark};
  const result=applySchedule(s,'2026-12-28');
  assert.equal(result.ticks['2026-10']?.a,undefined);
  assert.deepEqual(result.ticks['2026-11'].a,mark);
  assert.equal(result.ticks['2026-12']?.a,undefined);
  assert.deepEqual(Object.values(result.txns).flat().filter(t=>t.debtId==='a'),[manual]);
  assert.equal(Object.values(result.txns).flat().filter(t=>t.debtId==='b').length,3);
  assert.deepEqual(applySchedule(result,'2026-12-28'),result);
});

test('Backfill retains a linked manual posting lacking a legacy mark, even with a skip flag',()=>{
  const s=sample();
  s.debts=[{id:'card',type:'td',name:'Thẻ',payDay:25,monthly:200000,startMonth:'2026-11'}];
  const manual={id:'receipt',name:'Ghi tay',type:'out',debtId:'card',amount:180000,date:'2026-11-22',accountId:'main'};
  s.txns['2026-11']=[manual];
  s.automation.skips['2026-11|debt|card']=true;
  const history=applySchedule(s,today);
  assert.deepEqual(history.txns['2026-11'],[manual]);
  assert.equal(history.ticks['2026-11'].card.txnId,manual.id);
  assert.equal(history.ticks['2026-11'].card.amount,manual.amount);
  assert.equal(monthSummary({...history,today}).balanceTotal,4820000);
  assert.deepEqual(applySchedule(history,today),history);
});
