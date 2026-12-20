// Independent, manually valued assets. Cash comes from the wallet ledger, never from this list.
export const assetKinds=Object.freeze({property:'Bất động sản',vehicle:'Phương tiện',gold:'Vàng',investment:'Đầu tư',other:'Khác'});
export function validAsset(a){
 if(!a||typeof a.name!=='string'||!a.name.trim()||a.name.length>80||!Object.hasOwn(assetKinds,a.kind)||!Number.isSafeInteger(a.amount)||a.amount<0||typeof a.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(a.date))return false;
 const d=new Date(a.date+'T12:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===a.date;
}
export function assetSummary(cash,assets=[]){
 const other=assets.reduce((t,a)=>t+a.amount,0);return {cash,other,total:cash+other};
}
const n=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!=null)el.textContent=text;return el;};
export function renderAssets({assets,cash,hidden,format,onEdit}){
 const s=assetSummary(cash,assets),amount=v=>hidden?'••••••':format(v);
 document.getElementById('asset-total').textContent=amount(s.total);
 document.getElementById('asset-cash').textContent=amount(s.cash);
 const bar=document.querySelector('.asset-bar'),key=document.querySelector('.asset-key');
 bar.hidden=key.hidden=hidden||s.cash<0||s.other<0||s.total<=0;
 document.getElementById('asset-share').style.width=(bar.hidden?0:100*s.cash/s.total)+'%';
 const list=document.getElementById('asset-list');list.replaceChildren();
 if(!assets.length){list.append(n('p','asset-empty','Chưa có tài sản khác. Thêm nhà, xe, vàng hoặc khoản đầu tư để theo dõi giá trị.'));return;}
 for(const a of [...assets].sort((a,b)=>b.amount-a.amount||a.name.localeCompare(b.name,'vi'))){
  const row=n('button','asset-row');row.type='button';row.onclick=()=>onEdit(a.id);
  const info=n('span','');info.append(n('b','',a.name),n('small','',assetKinds[a.kind]+' · '+a.date.split('-').reverse().join('/')));
  row.append(info,n('strong','',amount(a.amount)),n('span','asset-chevron','›'));list.append(row);
 }
}
