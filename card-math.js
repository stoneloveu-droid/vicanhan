// Read-only estimates in whole đồng. No debt, transaction or payment state.
import { dueDate } from './finance.js?v=303a6507b01b';

export const cardTerms=[3,6,9,12];
const amount=n=>Number.isSafeInteger(n)&&n>=0;
const check=(ok,message)=>{if(!ok)throw new Error(message);};
function monthAt(first,offset,day){
  const [year,month]=first.split('-').map(Number);
  const index=month-1+offset;
  const y=year+Math.floor(index/12);
  check(y>=1000&&y<=9999,'Kiểm tra năm kết thúc.');
  return dueDate(y+'-'+String(index%12+1).padStart(2,'0'),day);
}

export function nextCardDate(today,day,paid){
  if(!Number.isInteger(day)||day<1||day>31)return '';
  const due=monthAt(today,0,day);
  return !paid&&today<=due?due:monthAt(today,1,day);
}

export function estimateCard({mode,balance,monthlyFee,totalFee,months,first,day=Number(first?.slice(-2))}){
  check(mode==='fee'||mode==='split','Chọn cách tính.');
  check(Number.isInteger(months)&&months>=1&&months<=60,'Số kỳ phải từ 1 đến 60 tháng.');
  check(amount(balance)&&balance>0,'Nhập dư nợ toàn thẻ lớn hơn 0 đồng.');
  if(mode==='split')check(balance>=months,'Dư nợ phải đủ để chia cho số kỳ.');
  check(/^\d{4}-\d{2}-\d{2}$/.test(first)&&Number.isInteger(day)&&day>=1&&day<=31&&
    monthAt(first,0,day)===first,'Chọn ngày trả kỳ đầu.');
  const split=mode==='split';
  if(split)check(amount(totalFee),'Nhập tổng phí và lãi trả góp, nhập 0 nếu được miễn.');
  check(amount(monthlyFee),'Nhập phí đáo hạn mỗi tháng, nhập 0 nếu được miễn.');
  const renewalTotal=monthlyFee*months;
  check(amount(renewalTotal)&&(!split||amount(balance+totalFee)),'Số tiền vượt mức tính chính xác.');
  // Divide principal and fees independently. Both remainders go to the last term.
  const part=(n,i)=>Math.floor(n/months)+(i===months-1?n%months:0);
  let left=balance;
  const rows=Array.from({length:months},(_,i)=>{
    const principal=split?part(balance,i):0,fee=split?part(totalFee,i):monthlyFee;
    left-=principal;
    return {date:monthAt(first,i,day),principal,fee,paid:principal+fee,left};
  });
  return {rows,renewalTotal,fees:split?totalFee:renewalTotal,total:split?balance+totalFee:renewalTotal,
    firstDifference:rows[0].paid-monthlyFee,feeDifference:split?totalFee-renewalTotal:0};
}
