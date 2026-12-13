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
