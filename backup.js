import {validAsset} from './assets.js?v=55b00c8ab85e';
import { isBankCode, validRollover } from './bank-catalog.js?v=55b00c8ab85e';
import { assertPlanLedger } from './card-math.js?v=55b00c8ab85e';
import { localDate } from './finance.js?v=55b00c8ab85e';
import { normalizeData } from './data-schema.js?v=55b00c8ab85e';
import { applySchedule } from './schedule.js?v=55b00c8ab85e';

// The original export was a bare persisted() object. Keep its shape so that
// old files still work and new metadata never becomes a Firestore field.
const fields='debts income expense ticks txns savings loanBook walletBase lastAutoMonth automation balanceNotes monthlyPlans recurringPlans'.split(' ');
export const MAX_FILE_BYTES=4*1024*1024;
export function writeBackup(state){
  return JSON.stringify({...state,backupVersion:state.assets?.length?2:1,exportedAt:new Date().toISOString()},null,2);
}

const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const reserved=k=>k==='prototype'||Object.hasOwn(Object.prototype,k);
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_.:|~-]{1,240}$/.test(x)&&!reserved(x);
const month=x=>typeof x==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(x);
const date=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\d$/.test(x)&&localDate(new Date(x+'T12:00:00'))===x;
const money=x=>Number.isSafeInteger(x)&&x>=0;
const validDay=x=>x==null||Number.isInteger(x)&&x>=1&&x<=31;

function check(condition){
  if(!condition)throw new Error('Bản sao không hợp lệ. Hãy chọn tệp JSON đầy đủ do Ví của tôi xuất.');
}
function inspect(value,level=0){
  check(level<16);
  if(typeof value==='number')check(Number.isFinite(value));
  if(value&&typeof value==='object'){
    for(const [key,item] of Object.entries(value)){
      check(!reserved(key));inspect(item,level+1);
    }
  }
}
function rows(items,validate,seen=new Set()){
  check(Array.isArray(items));
  for(const item of items){
    check(object(item)&&validId(item.id)&&!seen.has(item.id));
    seen.add(item.id);
    check(typeof item.name==='string'&&item.name.trim()&&
      (item.note==null||typeof item.note==='string'));
    validate(item);
  }
}
function months(map,validate){
  check(object(map));
  for(const [key,value] of Object.entries(map)){check(month(key));validate(value,key);}
}
function plans(group){
  check(object(group));
  for(const kind of ['income','expense']){
    rows(group[kind]??[],p=>check(money(p.amount)&&validDay(p.payDay)&&
      (!p.startMonth||month(p.startMonth))&&(!p.debtId||validId(p.debtId))));
    if(group.excluded){
      const ids=group.excluded[kind]??[];
      check(Array.isArray(ids)&&ids.every(validId));
    }
  }
}
function validate(state){
  check(fields.every(key=>Object.hasOwn(state,key))&&Object.keys(state).every(k=>fields.includes(k)||k==='assets'));
  check(Number.isSafeInteger(state.walletBase)&&typeof state.lastAutoMonth==='string');
  check(Array.isArray(state.income)&&Array.isArray(state.expense));
  plans(state);months(state.recurringPlans,plans);months(state.monthlyPlans,plans);
  rows(state.debts,d=>{
    check(!Object.hasOwn(d,'bankCode')||isBankCode(d.bankCode));
    if(Object.hasOwn(d,'autoCardName'))check(d.type==='td'&&typeof d.autoCardName==='boolean');
    // Historical rollover data can exceed today's remaining installment principal.
    if(Object.hasOwn(d,'rollover'))check(d.type==='td'&&validRollover(d.rollover)&&
      (!!d.installment||d.rollover.amount<=(d.used||0)));
    check(validDay(d.payDay)&&(!d.startMonth||month(d.startMonth))&&(!d.disburseDate||date(d.disburseDate)));
    if(d.activity)months(d.activity,v=>check(typeof v==='boolean'));
    if(d.type==='tc'){
      check(money(d.principal)&&d.principal>0&&Number.isFinite(d.rate)&&d.rate>=0&&
        Number.isInteger(d.totalTerm)&&d.totalTerm>=1&&d.totalTerm<=600&&
        Number.isInteger(d.curTerm)&&d.curTerm>=0&&d.curTerm<=d.totalTerm);
    }else check(d.type==='td'&&money(d.monthly)&&money(d.used??0)&&money(d.limit??0));
  });
  if(Object.hasOwn(state,'assets'))rows(state.assets,x=>check(validAsset(x)));
  rows(state.savings,x=>check(money(x.amount)&&(!x.dateISO||date(x.dateISO))));
  rows(state.loanBook,x=>check(money(x.amount)));
  rows(state.balanceNotes,n=>check(Number.isSafeInteger(n.amount)&&(!n.date||date(n.date))&&
    (!n.accountId||validId(n.accountId))&&(!n.includedTxnIds||
      Array.isArray(n.includedTxnIds)&&n.includedTxnIds.every(validId))));
  const seen=new Set();
  months(state.txns,(items,key)=>rows(items,t=>{
    check(['in','out','transfer'].includes(t.type)&&money(t.amount)&&
      (!t.date||date(t.date)&&t.date.startsWith(key)));
    for(const ref of [t.debtId,t.planId,t.accountId,t.toAccountId,t.scheduleKey])check(!ref||validId(ref));
  },seen));
  months(state.ticks,(marks,key)=>{
    check(object(marks));
    for(const [id,mark] of Object.entries(marks)){
      check(validId(id)&&object(mark)&&money(mark.amount)&&(!mark.date||date(mark.date)));
      if(mark.txnId)check(state.txns[key]?.some(t=>t.id===mark.txnId&&t.debtId===id&&t.type==='out'));
    }
  });
  assertPlanLedger(state);
  const a=state.automation;
  check(object(a)&&typeof a.enabled==='boolean'&&month(a.fromMonth)&&object(a.skips));
  check(Object.entries(a.skips).every(([k,v])=>validId(k)&&typeof v==='boolean'));
}

// Validation and preview are purely local. The caller must confirm the exact
// preview and compare the current wallet with its original snapshot at commit.
export function readBackup(raw,today=localDate()){
  let file;
  try{file=JSON.parse(raw);}catch{throw new Error('Không đọc được JSON. Hãy chọn lại bản sao.');}
  check(object(file));inspect(file);
  if(Object.hasOwn(file,'backupVersion')){
    if(file.backupVersion!==1&&file.backupVersion!==2)throw new Error('Phiên bản bản sao chưa được hỗ trợ.');
    check(file.backupVersion!==2 || Array.isArray(file.assets));
    check(file.backupVersion!==1 || !file.assets?.length);
    check(typeof file.exportedAt==='string'&&Number.isFinite(Date.parse(file.exportedAt)));
    delete file.backupVersion;delete file.exportedAt;
  }
  validate(file);
  const preview=applySchedule(normalizeData(file),today);
  validate(preview);
  return preview;
}
