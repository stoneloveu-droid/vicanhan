import test from 'node:test';
import assert from 'node:assert/strict';
import { readBackup,writeBackup } from '../backup.js';
import { validRollover,cardMode,automaticCardName,cardDisplayName,feeRate } from '../bank-catalog.js';
import { projectCardPlans } from '../card-math.js';

const card={id:'c',type:'td',bankCode:'VPB',autoCardName:true,name:'VPBank · Đáo hạn',used:12500000,limit:50000000,
  monthly:650000,payDay:25,rollover:{amount:5000000,fee:90000}};
const state={debts:[card],ticks:{},txns:{},expense:[],income:[],savings:[],loanBook:[],balanceNotes:[],
  walletBase:0,lastAutoMonth:'',monthlyPlans:{},recurringPlans:{},automation:{enabled:false,fromMonth:'2027-01',skips:{}}};
const load=s=>readBackup(writeBackup(s),'2027-01-26');

test('Tỷ lệ theo số tiền đáo hạn, không dùng hạn mức, dư nợ hay số tiền trên lịch',()=>{
  assert.equal(feeRate(card.rollover),'1,8%/tháng');
  assert.equal(feeRate({amount:5000000,fee:0}),'0%/tháng');
  assert.equal(feeRate({amount:5000000,fee:1}),'Dưới 0,001%/tháng');
  for(const rollover of [{amount:0,fee:0},{amount:-1,fee:2},{amount:3,fee:-1},{amount:2,fee:1.25},
    {amount:2,fee:'0'},{amount:1,fee:0,percentage:9},{amount:1,fee:Number.MAX_SAFE_INTEGER+1},{}]){
    assert.equal(validRollover(rollover),false);
    assert.equal(feeRate(rollover),'');
    assert.throws(()=>load({...state,debts:[{...card,rollover}]}));
  }
  assert.throws(()=>load({...state,debts:[{...card,rollover:{amount:12500001,fee:90000}}]}));
  assert.throws(()=>load({...state,debts:[{...card,autoCardName:'true'}]}));
  const s=load(state);
  assert.deepEqual(s.debts[0].rollover,card.rollover);
  assert.equal(s.debts[0].monthly,650000);assert.equal(s.debts[0].used,12500000);
  assert.deepEqual(s.txns,{});assert.deepEqual(s.ticks,{});
});

test('Tên tự tạo, tên riêng và tên dự phòng an toàn cho ngân hàng khác',()=>{
  assert.equal(automaticCardName('VPB','regular'),'VPBank · Tín dụng');
  assert.equal(automaticCardName('OTHER','regular'),'Thẻ tín dụng');
  assert.equal(automaticCardName('toString','rollover'),'Thẻ · Đáo hạn');
  assert.equal(cardDisplayName(card),'VPBank · Đáo hạn');
  assert.equal(cardDisplayName({...card,name:'Gia đình',autoCardName:false}),'Gia đình');
  assert.equal(cardDisplayName({name:'Khoản vay',type:'tc'}),'Khoản vay');
  const partial={...card,installment:{version:2,outsidePrincipal:2000000}};
  assert.equal(cardMode(partial),'installment');
  assert.equal(cardDisplayName(partial),'VPBank · Trả góp');
  assert.equal(cardDisplayName({...partial,autoCardName:false,name:'Gia đình'}),'Gia đình · Trả góp');
});

test('Bản sao thẻ trả góp giữ phí cũ như thông tin lịch sử, kể cả khi gốc đã giảm',()=>{
  const account={...card,rollover:{amount:10000000,fee:180000},used:5000000,monthly:0,
    installment:{version:1,id:'plan',createdDate:'2027-01-13',principal:10000000,firstDate:'2027-01-25',
      day:25,totalFee:0,months:2,previousMonthly:650000,previousDay:25,receipts:[{txnId:'r',date:'2027-01-25'}]}};
  const receipt={id:'r',debtId:'c',installmentId:'plan',installmentTerm:1,date:'2027-01-25',amount:5000000,
    type:'out',name:'Tên lưu trên biên nhận cũ',accountId:'main'};
  const s=load({...state,debts:[account],txns:{'2027-01':[receipt]}});
  assert.equal(s.debts[0].name,'VPBank · Đáo hạn');
  assert.deepEqual(s.debts[0].rollover,account.rollover);
  assert.equal(s.txns['2027-01'][0].name,receipt.name);
  const view=month=>projectCardPlans(s.debts,s.ticks,month).managed[0];
  assert.equal(cardDisplayName(view('2027-02')),'VPBank · Trả góp');
  assert.equal(cardDisplayName(view('2026-12')),'VPBank · Đáo hạn');
  assert.equal(view('2027-02').monthly,5000000);
  assert.equal(view('2026-12').monthly,650000);
});
