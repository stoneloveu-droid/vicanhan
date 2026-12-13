// Full or partial card plans are independent of payroll, loan math and bank connections.
// A plan is an obligation, not an expense. Only an explicit receipt changes cash.
const check=(ok,message='Dữ liệu trả góp không khớp. Hãy kiểm tra lại thẻ.')=>{if(!ok)throw Error(message);};
const vnd=n=>Number.isSafeInteger(n)&&n>=0;
const day=n=>Number.isInteger(n)&&n>=1&&n<=31;
const validDate=s=>typeof s==='string'&&/^[1-9]\d{3}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&
  new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const month=s=>s.slice(0,7);
const idOK=s=>typeof s==='string'&&/^[a-z0-9-]{1,96}$/i.test(s);

function due(first,offset,anchor){
  const [y,m]=first.split('-').map(Number);
  const last=new Date(Date.UTC(y,m+offset,0)).getUTCDate();
  const d=new Date(Date.UTC(y,m+offset-1,Math.min(anchor,last)));
  check(d.getUTCFullYear()<=9999,'Kiểm tra năm kết thúc.');
  return d.toISOString().slice(0,10);
}
export function installmentRows(p){
  check((p?.version===1||p?.version===2)&&idOK(p.id)&&validDate(p.createdDate)&&Array.isArray(p.receipts)&&
    day(p.previousDay)&&vnd(p.previousMonthly),'Phiên bản hoặc dữ liệu lịch không hợp lệ.');
  const {principal,totalFee,months,firstDate}=p;
  check(Number.isInteger(months)&&months>=1&&months<=60,'Nhập số kỳ từ 1 đến 60.');
  check(vnd(principal)&&principal>=months,'Dư nợ không đủ để chia theo số kỳ.');
  if(p.version===2){
    check(vnd(p.outsidePrincipal)&&vnd(p.originalBalance)&&principal+p.outsidePrincipal===p.originalBalance);
    check(vnd(p.monthlyPayment)&&p.monthlyPayment>0,'Nhập số tiền phải trả mỗi tháng.');
    const total=p.monthlyPayment*months;
    check(vnd(total),'Tổng tiền trả góp vượt mức tính chính xác.');
    check(total>=principal,'Tổng tiền các kỳ chưa đủ trả gốc. Kiểm tra số kỳ và số tiền mỗi tháng.');
    check(totalFee===total-principal);
  }else{
    // V1 agreements and past receipts retain the exact, original last-term rounding.
    check(vnd(totalFee)&&vnd(principal+totalFee)&&p.outsidePrincipal===undefined&&p.monthlyPayment===undefined&&p.originalBalance===undefined);
  }
  check(validDate(firstDate)&&firstDate>=p.createdDate&&day(p.day)&&due(firstDate,0,p.day)===firstDate,
    'Chọn ngày trả kỳ đầu từ hôm nay.');
  check(p.receipts.length<=months);
  const part=(value,i)=>Math.floor(value/months)+(i===months-1?value%months:0);
  let left=principal;
  return Array.from({length:months},(_,i)=>{
    // Equal principal rounded to whole đồng: distribute single đồng across the
    // last remainder periods, never exceed the fixed payment even at zero interest.
    const base=p.version===1?part(principal,i):
      Math.floor(principal/months)+Number(i>=months-principal%months);
    const fee=p.version===1?part(totalFee,i):p.monthlyPayment-base;
    left-=base;
    return {term:i+1,date:due(firstDate,i,p.day),principal:base,fee,amount:base+fee,left,receipt:p.receipts[i]||null};
  });
}

export function proposeCardPlan(s,id,terms,today,planId){
  const d=s.debts.find(x=>x.id===id);
  const current=month(today);
  check(d&&d.type==='td'&&!d.settled&&!d.installment,'Thẻ không còn khả dụng hoặc đã có lịch trả góp.');
  check((!d.startMonth||d.startMonth<=current)&&
    Object.keys(d.activity||{}).filter(m=>m<=current).sort().map(m=>d.activity[m]).at(-1)!==false&&
    !Object.entries(d.activity||{}).some(([m,v])=>m>current&&!v),'Kiểm tra thời hạn theo dõi thẻ.');
  const {principal,monthlyPayment,months,firstDate}=terms;
  check(vnd(d.used)&&vnd(principal)&&principal>0&&principal<=d.used,'Số tiền chuyển phải lớn hơn 0 và không vượt dư nợ thẻ.');
  check(vnd(monthlyPayment)&&monthlyPayment>0,'Nhập số tiền phải trả mỗi tháng.');
  check(Number.isInteger(months)&&months>=1&&months<=60,'Nhập số kỳ từ 1 đến 60.');
  const p={version:2,id:planId,createdDate:today,principal,months,firstDate,day:terms.day,
    originalBalance:d.used,outsidePrincipal:d.used-principal,monthlyPayment,totalFee:monthlyPayment*months-principal,
    previousMonthly:d.monthly,previousDay:Number(d.payDay||1),receipts:[]};
  const rows=installmentRows(p);
  const mark=s.ticks?.[current]?.[id];
  check(mark||due(today,0,p.previousDay)>=today||!p.previousMonthly||s.automation?.skips?.[current+'|debt|'+id],
    'Khoản trả cũ đã qua hạn. Hãy đối chiếu khoản này trước khi chuyển.');
  check(!mark||month(p.firstDate)>current,'Tháng này đã trả. Chọn kỳ đầu từ tháng sau.');
  check(!Object.entries(s.ticks||{}).some(([m,marks])=>m>current&&marks[id])&&
    !Object.entries(s.txns||{}).some(([m,list])=>m>=current&&list.some(t=>t.debtId===id&&
      (m>current||!mark||t.date>today))),'Đã có giao dịch trên thẻ. Hãy đối chiếu trước khi chuyển.');
  return {plan:p,rows};
}

export function assertPlanLedger(s){
  const all=Object.values(s.txns||{}).flat();
  const matched=new Set(),plans=new Set();
  for(const d of s.debts||[]){
    if(!Object.hasOwn(d,'installment'))continue;
    const p=d.installment,rows=installmentRows(p);
    check(d.type==='td'&&d.monthly===0&&d.payDay===p.day&&!plans.has(p.id));
    plans.add(p.id);
    const start=month(p.createdDate);
    const prior=s.ticks?.[start]?.[d.id];
    check(!Object.entries(s.ticks||{}).some(([m,marks])=>marks[d.id]&&m>=start&&
      !(m===start&&month(p.firstDate)>m&&(!marks[d.id].date||marks[d.id].date<=p.createdDate))));
    check(!all.some(t=>t.debtId===d.id&&!t.installmentId&&t.date>=p.createdDate&&
      !(prior&&t.date===p.createdDate)));
    let remaining=p.principal,last=p.createdDate;
    for(let i=0;i<p.receipts.length;i++){
      const row=rows[i],r=p.receipts[i];
      check(r&&idOK(r.txnId)&&!matched.has(r.txnId)&&validDate(r.date)&&r.date>=last&&r.date>=row.date);
      const found=all.filter(t=>t.id===r.txnId);
      check(found.length===1);
      const t=found[0];
      check(t.installmentId===p.id&&t.installmentTerm===i+1&&t.debtId===d.id&&t.type==='out'&&
        t.accountId==='main'&&!t.automatic&&!t.planId&&
        t.amount===row.amount&&t.date===r.date&&s.txns[month(r.date)]?.includes(t));
      matched.add(t.id);
      remaining=row.left;last=r.date;
    }
    check(d.used===remaining+(p.outsidePrincipal??0));
  }
  check(!all.some(t=>t.installmentId&&!matched.has(t.id)));
}

// Restoring the former charge after its deadline could cause automatic backfill.
// Never synthesize or erase a past cash movement when reversing a conversion.
export function canCancelCardPlan(s,d,today){
  const p=d.installment;
  return !p.receipts.length&&today>=p.createdDate&&month(today)===month(p.createdDate)&&
    (!!s.ticks?.[month(today)]?.[d.id]||due(today,0,p.previousDay)>today||!s.automation?.enabled);
}

// Atomic proposal: operate only on a private copy. The caller must verify the
// displayed source snapshot both locally and inside every Firestore retry.
export function changeCardPlan(state,id,action,today){
  const s=structuredClone(state);
  assertPlanLedger(s);
  const d=s.debts.find(x=>x.id===id);
  if(action.kind==='start'){
    const {plan}=proposeCardPlan(s,id,action.terms,today,action.planId);
    // Keep prior amounts in the plan for history. Old clients see 0 and cannot
    // auto-post the superseded monthly payment.
    if(Object.hasOwn(d,'debt')){plan.previousDebt=d.debt;delete d.debt;}
    Object.assign(d,{installment:plan,monthly:0,payDay:plan.day});
  }else{
    const p=d?.installment;
    check(p&&p.id===action.planId&&validDate(today),'Lịch đã thay đổi. Vui lòng mở lại thẻ.');
    const rows=installmentRows(p),index=p.receipts.length;
    const key=month(today);
    if(action.kind==='record'){
      const row=rows[index];
      check(row&&row.term===action.term&&row.date<=today,'Kỳ này đã ghi hoặc chưa đến hạn.');
      const entries=Object.values(s.txns||{}).flat();
      check(idOK(action.txnId)&&!entries.some(x=>x.id===action.txnId));
      // An existing balance snapshot may have covered the payment already.
      // As with manual entries, preserve its previous transaction inclusion set.
      for(const n of s.balanceNotes||[])if(n.date===today&&!Array.isArray(n.includedTxnIds))
        n.includedTxnIds=entries.filter(t=>t.date<=n.date).map(t=>t.id);
      (s.txns[key] ||= []).push({id:action.txnId,date:today,name:'Trả góp: '+d.name+' · Kỳ '+row.term,
        amount:row.amount,type:'out',accountId:'main',debtId:id,installmentId:p.id,installmentTerm:row.term});
      p.receipts.push({date:today,txnId:action.txnId});
      d.used=row.left+(p.outsidePrincipal??0);
    }else if(action.kind==='undo'){
      const last=p.receipts.at(-1);
      check(last&&last.txnId===action.txnId&&month(last.date)===key,'Chỉ hoàn tác được lần ghi gần nhất trong tháng này.');
      check(!(s.balanceNotes||[]).some(n=>n.date>=last.date&&(!n.includedTxnIds||n.includedTxnIds.includes(last.txnId))),
        'Đã đối chiếu số dư sau khi ghi kỳ này. Kiểm tra lại số dư trước khi sửa.');
      s.txns[key]=s.txns[key].filter(t=>t.id!==last.txnId);
      p.receipts.pop();d.used+=rows[index-1].principal;
    }else if(action.kind==='cancel'){
      check(canCancelCardPlan(s,d,today),
        'Không thể hủy khi đã ghi trả góp hoặc lịch cũ đã qua hạn.');
      if(Object.hasOwn(p,'previousDebt'))d.debt=p.previousDebt;
      d.monthly=p.previousMonthly;d.payDay=p.previousDay;delete d.installment;
    }else throw Error('Thao tác trả góp không hợp lệ.');
  }
  assertPlanLedger(s);
  return s;
}

// View-only marks: a late payment belongs to the original due period but its
// actual cash movement stays in the month it was recorded. Never persist these.
export function projectCardPlans(debts,ticks,currentMonth){
  const marks={...ticks[currentMonth]};
  const managed=debts.map(d=>{
    const p=d.installment;
    if(!p)return d;
    const original=month(p.createdDate);
    if(currentMonth<original||currentMonth===original&&marks[d.id]&&!marks[d.id].installment)
      return {...d,monthly:p.previousMonthly,payDay:p.previousDay,used:p.originalBalance??p.principal,legacyPeriod:true};
    const rows=installmentRows(p),row=rows.find(r=>month(r.date)===currentMonth);
    const paid=rows.filter(r=>r.receipt&&month(r.receipt.date)<=currentMonth);
    const used=(paid.at(-1)?.left??p.principal)+(p.outsidePrincipal??0);
    if(row?.receipt)marks[d.id]={txnId:row.receipt.txnId,amount:row.amount,date:row.receipt.date,
      principal:row.principal,interest:row.fee,installment:true};
    return {...d,used,monthly:row?.amount||0,payDay:row?Number(row.date.slice(-2)):null,
      installmentTerm:row?.term||0,settled:used===0};
  });
  return {managed,marks};
}
