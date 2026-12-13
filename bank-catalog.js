// This is a closed list of display choices, never a URL supplied by a wallet.
export const cardBanks=Object.freeze({
  ACB:'ACB', AGRIBANK:'Agribank', BIDV:'BIDV', HSBC:'HSBC', MB:'MB Bank',
  OCB:'OCB', STB:'Sacombank', SHINHAN:'Shinhan Bank', TCB:'Techcombank',
  TPB:'TPBank', VCB:'Vietcombank', VIB:'VIB', VPB:'VPBank'
});
export function cardBankName(code){
  return typeof code==='string'&&Object.hasOwn(cardBanks,code)?cardBanks[code]:'';
}
export function isBankCode(code){
  return code==='OTHER'||!!cardBankName(code);
}

// Tracking is descriptive. The schedule remains driven by the explicit
// monthly amount or an existing installment plan, never by the fee metadata.
export function validRollover(x){
  return !!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===2&&
    Number.isSafeInteger(x.amount)&&x.amount>0&&Number.isSafeInteger(x.fee)&&x.fee>=0;
}
export function cardMode(card){
  if(card?.type!=='td')return '';
  if(card.installment&&!card.legacyPeriod)return 'installment';
  return validRollover(card.rollover)?'rollover':'regular';
}
export function automaticCardName(code,mode){
  const bank=cardBankName(code);
  const label=mode==='installment'?'Trả góp':mode==='rollover'?'Đáo hạn':'Tín dụng';
  return !bank&&mode==='regular'?'Thẻ tín dụng':(bank||'Thẻ')+' · '+label;
}
export function cardDisplayName(card){
  const mode=cardMode(card);
  if(!mode)return card?.name||'';
  if(card.autoCardName===true||!card.name)return automaticCardName(card.bankCode,mode);
  // Do not change saved labels or the text of prior receipts.
  if(mode==='installment'&&!/trả góp/iu.test(card.name))return card.name+' · Trả góp';
  return card.name;
}
export function feeRate(info){
  if(!validRollover(info))return '';
  const pct=info.fee/info.amount*100;
  if(pct>0&&pct<0.001)return 'Dưới 0,001%/tháng';
  return pct.toLocaleString('vi-VN',{maximumFractionDigits:3})+'%/tháng';
}
