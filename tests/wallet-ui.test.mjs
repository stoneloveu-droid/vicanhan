import {test} from 'node:test';
import assert from 'node:assert/strict';
globalThis.window={};
const {identity,dueRows}=await import('../wallet-ui.js');

test('identity matches explicit names and canonical legacy IDs, not text fragments or user-defined wallets',()=>{
  assert.equal(identity({name:' tp Bank  ',type:'td'}),'TPB');
  assert.equal(identity({name:'Ví TPBank cá nhân',type:'td'}),'CARD');
  assert.equal(identity({name:'Ví VP',kind:'other'}),'OTHER');
  assert.equal(identity({name:'VPBank',kind:'cash'}),'CASH');
  assert.equal(identity({id:'vib1',name:'Thẻ đi chợ'}),'VIB');
  assert.equal(identity({id:'vib2',name:'VPBank'}),'VPB');
  assert.equal(identity({id:'vib1',bankCode:'TPB',name:'VPBank'}),'TPB');
  assert.equal(identity({id:'tp',name:'TPBank',bankCode:'NOT_LISTED',type:'td'}),'CARD');
  assert.equal(identity({id:'vp-td-02',name:'VPB savings',type:'td'}),'CARD');
  assert.equal(identity({id:'ocb',name:'Thẻ chính'}),'OCB');
  assert.equal(identity({id:'shin-tc',name:'Vay cá nhân'}),'SHINHAN');
});
test('due rows match calendar defaults, actual marks, disbursement and month end without writes',()=>{
  const debts=[
   {id:'old',type:'td',monthly:12},{id:'feb',type:'td',payDay:31,monthly:30},
   {id:'paid',type:'td',payDay:5,monthly:40,settled:true},
   {id:'later',type:'tc',payDay:7,disburseDate:'2028-02-08'},
   {id:'closed',type:'td',payDay:9,settled:true},
   {id:'next',type:'td',payDay:9,startMonth:'2028-03'},
   {id:'bad',type:'td',payDay:'no-day'}
  ];
  const state={currentMonth:'2028-02',debts,ticks:{'2028-02':{paid:{amount:25}}}};
  const clone=structuredClone(state);
  assert.deepEqual(dueRows(state).map(x=>[x.d.id,x.date,x.amount,x.paid]),[
    ['old','2028-02-01',12,false],['paid','2028-02-05',25,true],['feb','2028-02-29',30,false]
  ]);
  assert.deepEqual(state,clone);
  assert.equal(dueRows({...state,currentMonth:'2027-02'}).find(x=>x.d.id==='feb').date,'2027-02-28');
});
