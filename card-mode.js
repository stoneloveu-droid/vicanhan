import { fmt, fmtNoUnit } from './calc.js?v=303a6507b01b';
import { localDate } from './finance.js?v=303a6507b01b';
import { fmtInput, parseDong, showToast } from './ui-utils.js?v=303a6507b01b';
import { cardTerms, estimateCard, nextCardDate } from './card-math.js?v=303a6507b01b';

// Deliberately not part of wallet state, exports, storage or paymentAmount().
const drafts=new Map();
const modal=document.getElementById('modal-card-mode');
const el=id=>document.getElementById('cm-'+id);
const text=(id,value)=>{el(id).textContent=value;};
const vnd=n=>n!=null&&n!==''&&Number.isSafeInteger(+n)&&+n>=0?fmtNoUnit(+n):'';
const read=id=>el(id).value.trim()?parseDong(el(id).value):NaN;
const dateLabel=iso=>iso.split('-').reverse().join('/');
const signature=card=>JSON.stringify([localDate(),card]);
const button=(label,cls)=>{
  const b=document.createElement('button');
  b.type='button';b.className=cls;b.textContent=label;return b;
};
let active=null;

export function resetCardModes(){
  drafts.clear();
  if(!modal)return;
  window.closeModal(modal.id);
  window.closeModal('modal-debt-detail');
  document.getElementById('ddetail-content')?.replaceChildren();
  clearSheet();
}
function clearSheet(){
  active=null;
  modal.querySelectorAll('input').forEach(input=>{input.value='';delete input.dataset.raw;});
  for(const id of ['name','mark','rows','summary','payment','principal','fee','left','all'])text(id,'');
}
function stale(){
  if(!active||active.draft.key===signature(active.getCard()))return false;
  drafts.delete(active.id);
  window.closeModal(modal.id);
  showToast('Thẻ đã thay đổi. Mở lại thẻ để tính theo số liệu mới.');
  return true;
}
function description(d){
  const label=d.mode==='split'?'Trả góp':'Đáo hạn';
  return 'Dự tính · '+label+(d.months>0&&d.months<=60?' · '+d.months+' kỳ':'');
}
function updateDetail(preview,draft){
  preview.hidden=!draft;
  if(draft)preview.textContent=description(draft)+'\n'+(draft.summary||'Cần kiểm tra thông số');
}

export function appendCardMode(content,id,getCard){
  const draft=drafts.get(id);
  if(draft&&draft.key!==signature(getCard()))drafts.delete(id);
  const preview=document.createElement('div');
  preview.className='card-mode-preview';
  updateDetail(preview,drafts.get(id));
  const entry=button('Đổi cách tính','card-mode-entry');
  entry.setAttribute('aria-haspopup','dialog');
  entry.setAttribute('aria-controls',modal.id);
  entry.onclick=()=>{
    const card=getCard();
    if(!card){window.closeModal('modal-debt-detail');showToast('Không còn thẻ này trong Ví.');return;}
    const key=signature(card);
    const prior=drafts.get(id);
    const draft=prior?.key===key?prior:{
      key,mode:'fee',months:6,balance:vnd(card.used),monthly:vnd(card.monthly),total:'',
      first:nextCardDate(localDate(),Number(card.payDay||1),card.paid),day:Number(card.payDay||1)
    };
    active={id,draft,getCard,preview,original:vnd(card.monthly)};
    text('name',card.name);
    const badge=content.querySelector('.wa-mark');
    el('mark').replaceChildren(...(badge?[badge.cloneNode(true)]:[]));
    for(const field of ['balance','monthly','total']){
      const input=el(field);
      input.value=draft[field];fmtInput(input);
    }
    el('custom').value=cardTerms.includes(draft.months)?'':draft.months||'';
    el('first').value=draft.first;
    el('first').min=localDate();
    el('schedule').hidden=true;
    refresh(false);
    window.closeModal('modal-debt-detail');
    modal.classList.add('open');
    modal.querySelector('.msheet').scrollTop=0;
  };
  content.append(preview,entry);
}

function showSchedule(plan,draft){
  const split=draft.mode==='split',open=!el('schedule').hidden;
  el('toggle').setAttribute('aria-expanded',String(open));
  text('toggle',(open?'Thu gọn lịch':'Xem lịch dự tính')+' · '+draft.months+' kỳ');
  const list=el('rows');
  list.replaceChildren();
  if(!open)return;
  text('all','Tổng cần trả: '+fmt(plan.total)+' · Gốc cuối kỳ: '+fmt(plan.rows.at(-1).left));
  for(const row of plan.rows){
    const li=document.createElement('li');
    const date=document.createElement('span'),paid=document.createElement('b'),detail=document.createElement('small');
    date.textContent=dateLabel(row.date);
    paid.textContent=fmt(row.paid);
    detail.textContent=(split?'Gốc '+fmt(row.principal)+' · Phí '+fmt(row.fee):'Chỉ trả phí')+' · Còn '+fmt(row.left);
    li.append(date,paid,detail);list.append(li);
  }
}

function showComparison(plan,draft){
  const split=draft.mode==='split';
  const delta=(v,a,b)=>v===0?'bằng nhau':(v>0?a:b)+' '+fmt(Math.abs(v));
  const end=fmt(plan.rows.at(-1).left);
  const line='Sau '+draft.months+' kỳ: '+fmt(plan.fees)+' tiền phí, còn '+end+' tiền gốc.';
  const compare=split?
    'So với đáo hạn ('+fmt(plan.renewalTotal)+' phí), kỳ đầu '+
    (plan.firstDifference?delta(plan.firstDifference,'cần thêm','cần ít hơn'):'cần số tiền như nhau')+'; tổng phí '+delta(plan.feeDifference,'cao hơn','thấp hơn')+'.':
    'Mỗi tháng chỉ trả phí, không giảm dư nợ.';
  text('summary',line+'\n'+compare+(split?' Gốc và phí chia đều, phần lẻ dồn vào kỳ cuối.':''));
}
function refresh(remember=true){
  if(!active||stale())return;
  const {draft,preview,id,original}=active;
  const split=draft.mode==='split';
  for(const b of modal.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===draft.mode));
  for(const b of el('terms').querySelectorAll('button'))b.setAttribute('aria-pressed',String(+b.dataset.months===draft.months));
  el('custom-label').classList.toggle('selected',!!el('custom').value);
  el('split-field').hidden=!split;
  for(const field of ['balance','monthly','total','first'])draft[field]=el(field).value;
  el('prefill').hidden=!original||draft.monthly!==original;
  el('error').hidden=true;
  let plan;
  try{
    if(!draft.first||draft.first<localDate())throw Error('Chọn ngày trả kỳ đầu từ hôm nay.');
    plan=estimateCard({mode:draft.mode,balance:read('balance'),monthlyFee:read('monthly'),
      totalFee:read('total'),months:draft.months,first:draft.first,day:draft.day});
  }catch(error){
    text('error',error.message);el('error').hidden=false;
  }
  el('results').hidden=!plan;
  if(plan){
    const first=plan.rows[0];
    text('payment',fmt(first.paid));
    text('principal',fmt(first.principal));text('fee',fmt(first.fee));text('left',fmt(first.left));
    el('progress').style.width=(100*first.left/read('balance'))+'%';
    showComparison(plan,draft);
    showSchedule(plan,draft);
    draft.summary='Kỳ đầu '+fmt(first.paid)+' · Còn '+fmt(first.left)+' gốc';
  }else{
    draft.summary='';el('rows').replaceChildren();
  }
  if(remember){
    drafts.set(id,draft);updateDetail(preview,draft);
  }
}
if(modal){
  for(const n of cardTerms){
    const b=button(n+' kỳ','cm-term');b.dataset.months=n;
    b.onclick=()=>{if(active){active.draft.months=n;el('custom').value='';refresh();}};
    el('terms').insertBefore(b,el('custom-label'));
  }
  for(const b of modal.querySelectorAll('[data-mode]')){
    b.onclick=()=>{if(active){active.draft.mode=b.dataset.mode;refresh();}};
  }
  modal.addEventListener('input',event=>{
    if(!active||event.isComposing)return;
    if(event.target.hasAttribute('data-amount'))fmtInput(event.target,event);
    else if(event.target===el('custom'))active.draft.months=/^\d+$/.test(event.target.value)?Number(event.target.value):0;
    else if(event.target===el('first'))active.draft.day=Number(event.target.value.slice(-2));
    refresh();
  });
  el('toggle').onclick=()=>{
    el('schedule').hidden=!el('schedule').hidden;
    refresh();
    // Keep the action and the first dates visible together on short screens.
    if(el('schedule').hidden)modal.querySelector('.msheet').scrollTop=0;
    else el('toggle').scrollIntoView({block:'start'});
  };
  el('close').onclick=()=>window.closeModal(modal.id);
  el('back').onclick=()=>{
    if(!active||stale())return;
    const {id}=active;window.closeModal(modal.id);window.tapTop(id);
  };
  document.addEventListener('wallet:render',stale);
  new MutationObserver(()=>{
    if(!modal.classList.contains('open'))clearSheet();
  }).observe(modal,{attributes:true,attributeFilter:['class']});
}
