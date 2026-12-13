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
test('old debt labels match whole banks after known type prefixes, not arbitrary fragments',()=>{
  assert.equal(identity({name:'TD - VPBANK',type:'td'}),'VPB');
  assert.equal(identity({name:'Vay SHINHAN',type:'tc'}),'SHINHAN');
  assert.equal(identity({name:'Thẻ tín dụng: OCB',type:'td'}),'OCB');
  assert.equal(identity({name:'Vay VPBank cá nhân',type:'tc'}),'LOAN');
  assert.equal(identity({name:'Vay VPBank',type:'tc',bankCode:'OTHER'}),'LOAN');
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

test('an explicit neutral or invalid code never re-infers the old name or legacy ID',()=>{
  for(const bankCode of ['OTHER','',null,'__proto__','../TPB',{},'tpBank']){
    assert.equal(identity({id:'tp',name:'TPBank',type:'td',bankCode}),'CARD');
  }
  assert.equal(identity({id:'tp',name:'TPBank',type:'td',bankCode:'VIB'}),'VIB');
});

test('credit card backup retains explicit choices and rejects arbitrary bank codes',async()=>{
  const {readBackup,writeBackup}=await import('../backup.js');
  const state={debts:[{id:'tp',type:'td',name:'Thẻ gia đình',payDay:25,used:100,monthly:20}],
    txns:{},ticks:{},income:[],expense:[],savings:[],loanBook:[],walletBase:0,lastAutoMonth:'',
    monthlyPlans:{},recurringPlans:{},balanceNotes:[],automation:{enabled:false,fromMonth:'2026-12',skips:{}}};
  const restore=()=>readBackup(writeBackup(state),'2026-12-13').debts[0];
  assert.equal(identity(restore()),'TPB');
  for(const bankCode of ['VPB','OTHER']){
    state.debts[0].bankCode=bankCode;
    assert.equal(restore().bankCode,bankCode);
  }
  state.debts[0].bankCode='../bank.png';
  assert.throws(restore);
});
