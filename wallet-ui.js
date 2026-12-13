import { cardBankName, cardDisplayName, cardMode, feeRate } from './bank-catalog.js?v=cd2832ade418';
// Presentation only. Values and due dates come from the shared ledger.
import {fmt,getML} from './calc.js?v=cd2832ade418';
import {dueDate,escapeHTML,isDebtActive,isPaymentMonth,localDate,paymentAmount} from './finance.js?v=cd2832ade418';
import {showToast} from './ui-utils.js?v=cd2832ade418';
const brands={
 TPB:{name:'TPBank',word:'TP',color:'#5c2c9c',bg:'#f2ebff',shade:'#4a229f',light:'#a063dc',art:'<path d="M-1 37Q16 26 45 28V45H0Z" fill="#ff9b26"/><path d="M27 0h16v16z" fill="#8e5afb"/>'},
 VPB:{name:'VPBank',word:'VP',color:'#007950',bg:'#e7fff1',shade:'#00513e',light:'#24916d',art:'<path d="M0 29L16 36L42 29V42H0" fill="#1ebd77"/><circle cx="35" cy="8" r="3.3" fill="#f0574a"/>'},
 VIB:{name:'VIB',word:'VIB',color:'#0450ab',bg:'#eaf4ff',shade:'#145dc2',light:'#3e91d7',art:'<path d="M1 36Q20 26 42 34V42H0Z" fill="#ffac21"/><path d="M26 0L42 12V0Z" fill="#f8862a"/>'},
 OCB:{name:'OCB',word:'OCB',color:'#00624d',bg:'#ebfff2',shade:'#155d4b',light:'#398659',art:'<path d="M0 43L15 31h13L14 43Z" fill="#14a780"/><path d="M16 43L31 31h12L29 43Z" fill="#ffc053"/>'},
 CASH:{name:'Tiền mặt',symbol:'cash',color:'#865b25',bg:'#fff4db',shade:'#724125',light:'#ba8654'},
 OTHER:{name:'Ví khác',symbol:'wallet',color:'#485264',bg:'#e7ebf1',shade:'#364358',light:'#748193'}
};
const bank=id=>Object.hasOwn(brands,id)?brands[id]:brands.OTHER;
// The PNG sits over the vector fallback. A missing file must not break the wallet.
globalThis.document?.addEventListener?.('error',event=>{
  if(event.target?.matches?.('.wa-logo > img'))event.target.remove();
},true);
function mark(id){
 const b=bank(id), name=cardBankName(id);
 const img=name?`<img width="40" height="40" alt="" src="./bank-logos/${id}.png">`:'';
 const label=name?`role="img" aria-label="${name}"`:'aria-hidden="true"';
 const fallback=b.symbol?`<span>${icon(b.symbol)}</span>`:`<svg viewBox="0 0 42 42">${b.art}<text fill="${b.color}" x="21" y="26.5" text-anchor="middle" font-family="Arial,sans-serif" font-size="${b.word.length===3?14:17}" letter-spacing="-.6" font-weight="800">${b.word}</text></svg>`;
 return `<span class="wa-mark${name?' wa-logo':''}" style="color:${b.color};background:${b.bg}" ${label}>${fallback}${img}</span>`;
}
function waves(offset=0){
 return `<svg class="wa-wave" aria-hidden="true" viewBox="0 0 285 150" preserveAspectRatio="xMidYMid slice" fill="none">${Array.from({length:21},(_,i)=>`<path d="M${78+i*7} 180 C${246+offset+i*2} ${118-i*3},${135+offset+i*3} ${35-i},${305+i*3} ${-9+i*2}" stroke="white" stroke-width="${i%4?.8:1.6}" opacity="${.12+i*.008}"/>`).join('')}</svg>`;
}

const byId=id=>document.getElementById(id);
const symbols={
 cash:'M3 5h18v14H3zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M6 12h.3M18 12h.3',
 wallet:'M19 7H6a2 2 0 0 1 0-4h12v4M4 5v14a2 2 0 0 0 2 2h14v-5m1-6h-5a3 3 0 0 0 0 6h5z M16 13h.1',
 card:'M5 5h14q2 0 2 2v10q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM3 10h18M6 15h4',
 right:'M9 5l7 7-7 7',left:'M15 5l-7 7 7 7',in:'M18 6 6 18M16 18H6V8',out:'M6 18 18 6M8 6H18V16',transfer:'M4 8h16l-4-4M20 16H4l4 4',
 loan:'M3 9l9-5 9 5H3M6 12v5m6-5v5m6-5v5M3 20h18'
};
function icon(id){return `<svg class="wa-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${symbols[id]}"/></svg>`;}
const aliases=new Map([
 ['TPB','TPB'],['TPBANK','TPB'],['TP BANK','TPB'],['VPB','VPB'],['VP BANK','VPB'],['VPBANK','VPB'],
 ['VIB','VIB'],['OCB','OCB'],['HSBC','HSBC'],['SHINHAN','SHINHAN'],['SHINHAN BANK','SHINHAN'],['SHINHANBANK','SHINHAN'],
 ['VCB','VCB'],['VIETCOMBANK','VCB'],['ACB','ACB'],['TCB','TCB'],['TECHCOMBANK','TCB'],['BIDV','BIDV'],
 ['MBB','MB'],['MB','MB'],['MBBANK','MB'],['MB BANK','MB'],['AGRIBANK','AGRIBANK'],['SACOMBANK','STB'],['STB','STB']
]);
for(const [id,word,color,shade,light] of [
 ['SHINHAN','SH','#195cbc','#17428d','#478ddb'],['HSBC','HS','#b31832','#8f1730','#e65e62'],
 ['VCB','VC','#006948','#074231','#279a6d'],['TCB','TC','#c31636','#7d1131','#db4e56'],
 ['ACB','ACB','#115ab0','#113b8f','#517ac7'],['BIDV','BID','#035957','#034b48','#43a395'],
 ['MB','MB','#2240ab','#111875','#6669ed'],['AGRIBANK','AG','#a23847','#742a37','#c06877'],
 ['STB','STB','#1555b5','#153774','#3e71ca']
])brands[id]={word,color,shade,light,bg:'#f4f7ff',art:`<path d="M0 42v-6l42-7v13z" fill="${light}"/>`};
brands.CARD={...brands.OTHER,symbol:'card',shade:'#354763',light:'#6987b1'};
brands.LOAN={...brands.OTHER,symbol:'loan',shade:'#2e4c55',light:'#4b938b'};
// Legacy IDs came from the original wallet's bank registry, never from substring matching.
const oldIds=new Map([
 ['tp','TPB'],['ocb','OCB'],['vp-td','VPB'],['vp-tc','VPB'],
 ['shin-td','SHINHAN'],['shin-tc','SHINHAN'],['hsbc','HSBC'],['vib1','VIB'],['vib2','VIB']
]);
function legacyBankName(name,type){
 const exact=String(name||'').trim().normalize('NFD').replace(/\p{M}/gu,'').replace(/Đ/gi,'D').replace(/\s+/gu,' ').toUpperCase();
 const prefix=type==='td'?/^(?:TD|THE TIN DUNG)(?:\s*[-:·–]\s*|\s+)/u:
   type==='tc'?/^(?:VAY(?: TIN CHAP)?)(?:\s*[-:·–]\s*|\s+)/u:null;
 return aliases.get(exact)||(prefix?.test(exact)?aliases.get(exact.replace(prefix,'')):undefined);
}
function identity(item={}){
 if(item.kind==='cash')return 'CASH';
 const neutral=item.type==='td'?'CARD':item.type==='tc'?'LOAN':'OTHER';
 if(Object.hasOwn(item,'bankCode'))return cardBankName(item.bankCode)?item.bankCode:neutral;
 return legacyBankName(item.name,item.type)||oldIds.get(item.id)||neutral;
}
function bankMark(item){return mark(identity(item));}
function dueRows(state){
 const {currentMonth:month,ticks,debts}=state;
 const marks=ticks[month]||{};
 return debts.filter(d=>(marks[d.id]||(!d.settled&&isPaymentMonth(d,month)))&&Number.isInteger(+(d.payDay||1))&&+(d.payDay||1)>=1&&+(d.payDay||1)<=31)
   .map(d=>({d,date:dueDate(month,d.payDay||1),paid:!!marks[d.id],amount:paymentAmount(d,marks[d.id])}))
   .sort((a,b)=>a.date.localeCompare(b.date)||String(a.d.name).localeCompare(String(b.d.name),'vi'));
}
function openDebt(state,d,home){
 if(home&&state.walletHidden){showToast('Chạm biểu tượng mắt để hiện số tiền trước.');return;}
 if(home&&state.currentMonth!==localDate().slice(0,7)){window.switchPage('paid');return;}
 window.tapTop(d.id);
}
function makeRow(state,item,home){
 const {d,paid,date,amount}=item,hidden=home&&state.walletHidden;
 const b=document.createElement('button');b.type='button';b.className='wa-row';b.dataset.debtId=d.id;
 const when=date.slice(8)+'/'+date.slice(5,7);
 const status=paid?'Đã trả':date<localDate()?'Quá hạn':date===localDate()?'Đến hạn hôm nay':'Đến hạn';
 const tone=paid?'is-paid':date<=localDate()?'is-due':'';
 b.innerHTML=`${bankMark(d)}<span class="wa-info"><strong>${escapeHTML(cardDisplayName(d)||'Khoản nợ')}</strong><small class="${tone}">${status} · ${when}</small></span><strong class="wa-value">${hidden?'••••••':fmt(amount)}</strong>${icon('right')}`;
 b.onclick=()=>openDebt(state,d,home);return b;
}
function addStripCard(rail,id,name,label,amount,onOpen){
 const b=document.createElement('button'),palette=bank(id);
 b.type='button';b.className='wa-plastic';b.dataset.brand=id;
 b.style.setProperty('--wa-light',palette.light);b.style.setProperty('--wa-shade',palette.shade);
 b.innerHTML=waves()+`<span class="wa-brand">${mark(id)}<span>${escapeHTML(name)}</span></span><span class="wa-caption">${label}</span><strong>${amount}</strong>`;
 b.onclick=onOpen;rail.appendChild(b);return b;
}
function renderWalletDeck(state,summary){
 const rail=byId('wa-rail');if(!rail)return;
 const hidden=state.walletHidden,display=n=>hidden?'••••••':fmt(n);
 const current=localDate().slice(0,7);
 const cards=(state.managedDebts||state.debts).filter(d=>d.type==='td'&&isDebtActive(d,current)&&!d.settled);
 const old=rail.scrollLeft;
 rail.replaceChildren();
 for(const card of cards){
   const mode=cardMode(card);
   const caption=mode==='installment'?(card.installment.outsidePrincipal?'Tổng dư nợ còn lại':'Gốc còn lại theo lịch'):'Dư nợ thẻ hiện tại';
   const el=addStripCard(rail,identity(card),cardDisplayName(card),caption,display(Number(card.used)||0),()=>openDebt(state,card,true));
   if(card.autoCardName||mode==='installment')el.querySelector('.wa-brand').classList.add('wa-auto-name');
   if(mode==='rollover'){
     const fee=document.createElement('span');fee.className='wa-track-fee';
     fee.textContent=hidden?'Phí ••••••':'Phí '+display(card.rollover.fee)+' · '+feeRate(card.rollover);
     el.appendChild(fee);
   }
 }
 // There is one ledger, not a set of bank deposits. Never split its balance.
 if(!cards.length){
   addStripCard(rail,'OTHER','Dự kiến · '+getML(state.currentMonth),'Dư tháng sau chi phí',display(summary.monthlyBudget),()=>window.showMonthlyReport());
   addStripCard(rail,'CASH','Còn phải chi','Chi phí và nợ chưa trả',display(summary.reserved),()=>window.showRemainingExpenses());
 }
 if(cards.length===1)addStripCard(rail,'CASH','Còn phải chi','Kế hoạch · '+getML(state.currentMonth),display(summary.reserved),()=>window.showRemainingExpenses());
 rail.setAttribute('aria-label',cards.length?'Dư nợ thẻ, không phải số tiền trong ví':'Kế hoạch theo tháng');
 const dots=byId('wa-dots');dots.replaceChildren();
 for(let k=0;k<rail.children.length;k++)dots.appendChild(document.createElement('i'));
 function update(){
  const step=rail.firstElementChild.offsetWidth+12;
  const index=rail.scrollWidth-rail.clientWidth-rail.scrollLeft<3?rail.children.length-1:Math.round(rail.scrollLeft/step);
  [...dots.children].forEach((dot,k)=>dot.classList.toggle('active',k===index));
 }
 rail.onscroll=update;rail.scrollLeft=old;update();
 byId('wa-budget').textContent=display(summary.monthlyBudget);
 byId('wa-debt').textContent=display(cards.reduce((n,d)=>n+(Number(d.used)||0),0));
 byId('wa-card-total').hidden=!cards.length;
 const due=dueRows(state).filter(r=>!r.paid);
 const list=byId('wa-upcoming');list.replaceChildren();
 byId('wa-bills').hidden=due.length===0;
 due.slice(0,3).forEach(r=>list.appendChild(makeRow(state,r,true)));
 const history=byId('wa-recent');history.replaceChildren();
 const recent=summary.entries.slice().sort((a,b)=>(b.date||'').localeCompare(a.date||'')).slice(0,3);
 byId('wa-history').hidden=!recent.length;
 for(const t of recent){
   const row=document.createElement('div');row.className='wa-row';
   const kind=t.type==='in'?'in':t.type==='transfer'?'transfer':'out';
   const date=t.date?t.date.slice(8)+'/'+t.date.slice(5,7):getML(state.currentMonth);
   const title=hidden?{in:'Khoản thu',out:'Khoản chi',transfer:'Chuyển tiền'}[kind]:t.name||'Giao dịch';
   row.innerHTML=`<span class="wa-kind">${icon(kind)}</span><span class="wa-info"><strong>${escapeHTML(title)}</strong><small>${escapeHTML(date)}</small></span><strong class="wa-value ${kind==='in'?'is-paid':''}">${hidden?'••••••':(kind==='in'?'+':kind==='out'?'−':'')+fmt(t.amount)}</strong>`;
   history.appendChild(row);
 }
}
function renderDebtCalendar(state){
 const root=byId('wa-calendar');if(!root)return;
 const rows=dueRows(state),month=state.currentMonth,today=localDate();
 root.hidden=!rows.length;root.replaceChildren();if(!rows.length)return;
 const max=+dueDate(month,31).slice(8),day=n=>String(n).padStart(2,'0'),key=n=>month+'-'+day(n);
 const clamp=n=>Math.min(max-6,Math.max(1,n));
 const closest=rows.find(r=>!r.paid&&r.date>=today)||rows.filter(r=>!r.paid).at(-1)||rows[0];
 const same=root.dataset.period===month&&root.dataset.date===today;
 let picked=same?Number(root.dataset.selected):+closest.date.slice(8);
 let start=same?Number(root.dataset.start):clamp(picked-3);
 const monthLabel=getML(month);
 function draw(refocus){
  Object.assign(root.dataset,{period:month,date:today,selected:String(picked),start:String(start)});
  root.innerHTML=`<div class="wa-section"><h2>Lịch thanh toán</h2><div class="wa-controls"><button data-step="-1" aria-label="Các ngày trước" ${start===1?'disabled':''}>${icon('left')}</button><button data-step="0" aria-label="Về hôm nay">${month===today.slice(0,7)?'Hôm nay':monthLabel}</button><button data-step="1" aria-label="Các ngày sau" ${start===max-6?'disabled':''}>${icon('right')}</button></div></div><div class="wa-days" role="group" aria-label="${monthLabel}"></div><div class="wa-panel wa-day-list" aria-live="polite"></div>`;
  const days=root.querySelector('.wa-days'),list=root.querySelector('.wa-day-list');
  for(let i=start;i<start+7;i++){
    const date=key(i),entries=rows.filter(r=>r.date===date),weekday=['CN','T2','T3','T4','T5','T6','T7'][new Date(date+'T12:00:00').getDay()];
    const b=document.createElement('button');b.type='button';b.className='wa-day';b.dataset.day=String(i);
    b.setAttribute('aria-pressed',String(i===picked));
    if(date===today)b.setAttribute('aria-current','date');
    const status=entries.some(r=>!r.paid)?date<today?'overdue':'unpaid':entries.length?'paid':'empty';
    b.dataset.status=status;
    b.setAttribute('aria-label',`${weekday} ngày ${i} tháng ${+month.slice(5)} · ${entries.length} khoản, ${entries.filter(r=>!r.paid).length} chưa trả`);
    b.innerHTML=`<span>${weekday}</span><strong>${i}</strong><i></i>`;
    b.onclick=()=>{picked=i;draw(true)};days.appendChild(b);
  }
  const matches=rows.filter(r=>r.date===key(picked));
  if(!matches.length){
    const jump=document.createElement('button');jump.type='button';jump.className='wa-empty';
    jump.textContent=`${day(picked)}/${month.slice(5)} không có lịch · Xem ngày ${+closest.date.slice(8)}`;
    jump.onclick=()=>{picked=+closest.date.slice(8);start=clamp(picked-3);draw(true)};list.appendChild(jump);
  }
  let target=list;
  matches.forEach((r,k)=>{
    if(k===2){target=document.createElement('details');target.innerHTML=`<summary>Thêm ${matches.length-2} khoản cùng ngày</summary>`;list.appendChild(target);}
    target.appendChild(makeRow(state,r,false));
  });
  root.querySelectorAll('[data-step]').forEach(b=>{b.onclick=()=>{
    const delta=+b.dataset.step;
    if(delta){start=clamp(start+7*delta);picked=Math.max(start,Math.min(start+6,picked+delta*7));}
    else{picked=month===today.slice(0,7)?+today.slice(8):+closest.date.slice(8);start=clamp(picked-3);}
    draw(true);
  }});
  if(refocus)days.querySelector('[aria-pressed=true]').focus({preventScroll:true});
 }
 draw(false);
}

export {bankMark, identity, dueRows, renderWalletDeck, renderDebtCalendar};
