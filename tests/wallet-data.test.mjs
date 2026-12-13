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
