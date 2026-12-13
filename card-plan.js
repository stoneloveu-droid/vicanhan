import * as catalog from './bank-catalog.js?v=761809eaf35d';
import { fmt } from './calc.js?v=761809eaf35d';
import { fmtInput, parseDong, showToast } from './ui-utils.js?v=761809eaf35d';
import { installmentRows, proposeCardPlan, canCancelCardPlan } from './card-math.js?v=761809eaf35d';

const modal=document.getElementById('modal-card-plan');
const el=id=>document.getElementById('cm-'+id);
const text=(id,value)=>{el(id).textContent=value;};
const dateLabel=iso=>iso.split('-').reverse().join('/');
const button=(label,cls,click)=>{
  const b=document.createElement('button');
  b.type='button';b.className=cls;b.textContent=label;b.onclick=click;return b;
};
let session=null;

export function clearPlanSheet(){
  session=null;
  if(!modal)return;
  window.closeModal(modal.id);
  window.closeModal('modal-debt-detail');
  window.closeModal('modal-debt');
  document.getElementById('md-card-plan').replaceChildren();
  document.getElementById('ddetail-content')?.replaceChildren();
  reset();
}
function reset(){
  session=null;
  for(const id of ['name','mark','outside','balance','rows','summary','payment','principal','fee','all','actions','error'])text(id,'');
  for(const id of ['portion','monthly','custom','first'])el(id).value='';
}
function top(){modal.querySelector('.msheet').scrollTop=0;}
function message(value){
  el('error').hidden=!value;text('error',value||'');
}
function back(){
  if(!session||session.busy)return;
  if(session.stage==='review'){session.stage='edit';draw();top();return;}
  if(session.action){session.action=null;draw();top();return;}
  const {id,fromEdit}=session;
  window.closeModal(modal.id);
  if(fromEdit)window.openDebtEdit(id);else window.tapTop(id);
}
function choose(action){
  session.action=action;draw();top();
}
async function save(action){
  if(!session||session.busy)return;
  const current=session;
  current.busy=true;
  el('actions').querySelectorAll('button').forEach(b=>b.disabled=true);
  try{await current.commit(action);}
  catch(e){
    if(current===session){
      message(e.message||'Chưa lưu được. Mở lại thẻ và thử lại.');
      text('actions','');top();
    }
  }finally{current.busy=false;}
}
function showOutside(amount){
  el('outside').hidden=!(amount>0);
  text('outside',amount>0?'Còn '+fmt(amount)+' ngoài trả góp. Ví chưa theo dõi số phải trả phần này.':'');
}
function draw(){
  if(!session)return;
  const {source,id,today,card,stage,months,planId,action}=session;
  const step=action?.kind||stage;
  if(session.visibleStep!==step){
    session.stepMotion?.cancel();
    if(modal.classList.contains('open')&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      const flow=modal.querySelector('.msheet > .cm-flow');
      session.stepMotion=flow.animate?.([
        {opacity:0.72,transform:'translateY(7px)'},{opacity:1,transform:'translateY(0)'}
      ],{duration:185,easing:'cubic-bezier(.22,1,.36,1)'});
    }
    session.visibleStep=step;
  }
  const editing=stage==='edit',saved=stage==='saved';
  message('');
  text('title',saved?'Lịch trả góp':editing?'Chuyển thành trả góp':'Kiểm tra lịch');
  text('caption',saved?'Tổng dư nợ còn lại':'Dư nợ toàn thẻ');
  text('balance',fmt(card.used));
  el('inputs').hidden=!editing;
  el('estimate').hidden=true;
  el('whole').setAttribute('aria-pressed',String(!session.partial));
  el('partial').setAttribute('aria-pressed',String(session.partial));
  el('portion-field').hidden=!session.partial;
  showOutside(0);
  el('results').hidden=true;
  el('rows').hidden=true;
  text('rows','');text('actions','');
  for(const b of el('terms').querySelectorAll('button'))b.setAttribute('aria-pressed',String(months===+b.dataset.months));
  el('custom-label').classList.toggle('selected',!!el('custom').value);
  const add=(id,label,callback,secondary=false)=>{
    const b=button(label,secondary?'cm-secondary':'cm-primary',callback);
    b.id='cm-'+id;el('actions').append(b);
  };
  let plan,rows;
  if(saved){
    plan=card.installment;
    rows=installmentRows(plan);
  }else{
    text('summary','Chỉ lập lịch theo điều khoản bạn nhập. Không chuyển tiền hay gửi yêu cầu tới ngân hàng.');
    const principal=session.partial?parseDong(el('portion').value):card.used;
    if(!Number.isSafeInteger(principal)||principal<=0||principal>card.used){
      message('Số tiền chuyển phải lớn hơn 0 và không vượt dư nợ thẻ.');return;
    }
    showOutside(card.used-principal);
    if(!months&&!el('custom').value)return;
    const terms={months,firstDate:el('first').value,day:session.day,principal,
      monthlyPayment:parseDong(el('monthly').value)};
    try{({plan,rows}=proposeCardPlan(source,id,terms,today,planId));}
    catch(e){message(e.message);return;}
    if(editing){
      add('review','Xem lịch trả góp',()=>{session.stage='review';draw();top();});
    }else{
      text('summary','Lịch này thay khoản trả cũ từ hôm nay, không sửa lịch sử. Ngày và số tiền sẽ khóa sau xác nhận. Ví không tự ghi chi hay gửi yêu cầu đến ngân hàng.');
      add('confirm','Xác nhận chuyển trả góp trong Ví',()=>save({kind:'start',planId,terms}));
      add('revise','Sửa thông số',back,true);
    }
  }
  el('results').hidden=false;
  showOutside(plan.outsidePrincipal);
  el('estimate').hidden=plan.version!==2;
  text('fee-label',plan.version===2?'Tổng lãi và phí ước tính':'Tổng phí và lãi');
  const n=plan.receipts.length,next=rows[n],last=rows[n-1];
  const readOnly=saved&&session.selected!==today.slice(0,7);
  const focus=readOnly?rows.find(r=>r.date.startsWith(session.selected)):next;
  text('kicker',focus?'Kỳ '+focus.term+'/'+plan.months+' · '+dateLabel(focus.date):
    readOnly?'Không có kỳ trong tháng đang xem':'Đã ghi đủ '+plan.months+' kỳ');
  text('payment',fmt(focus?.amount||0));
  text('principal',fmt(plan.principal));text('fee',fmt(plan.totalFee));
  text('all',fmt(plan.principal+plan.totalFee));
  if(saved){
    text('summary',next?'Đã ghi '+n+'/'+plan.months+' kỳ. Chỉ ghi sau khi bạn đã thanh toán. Ví không tự trừ tiền.':'Đã ghi đủ các kỳ trả góp.');
    if(readOnly){
      text('summary','Đang xem lịch. Chọn tháng hiện tại để ghi nhận thanh toán.');
    }else if(action){
      const confirm=action.kind==='record'?'Ghi chi '+fmt(next.amount)+' hôm nay cho kỳ '+next.term+'? Chỉ xác nhận nếu đã trả và số tiền này chưa được trừ trong Ví.':
        action.kind==='undo'?'Hoàn tác đúng khoản chi '+fmt(last.amount)+' của kỳ '+last.term+' và khôi phục gốc '+fmt(last.principal)+' trong Ví?':
        'Hủy lịch chưa trả kỳ nào và khôi phục khoản trả hàng tháng trước đây?';
      text('summary',confirm+' Không thực hiện giao dịch ngân hàng.');
      add('accept','Xác nhận',()=>save(action));
      add('cancel-action','Quay lại',back,true);
    }else{
      if(next&&next.date<=today)add('record','Ghi đã trả kỳ '+next.term,()=>choose({kind:'record',planId,term:next.term,txnId:'t-'+crypto.randomUUID()}));
      if(last?.receipt.date.slice(0,7)===today.slice(0,7))
        add('undo','Hoàn tác kỳ vừa ghi',()=>choose({kind:'undo',planId,txnId:last.receipt.txnId}),true);
      if(canCancelCardPlan(source,card,today))
        add('cancel-plan','Hủy chuyển trả góp',()=>choose({kind:'cancel',planId}),true);
    }
  }
  if(!editing){
    el('rows').hidden=false;
    for(const r of rows){
      const li=document.createElement('li');
      const date=document.createElement('span'),paid=document.createElement('b'),detail=document.createElement('small');
      date.textContent='Kỳ '+r.term+' · '+dateLabel(r.date);
      paid.textContent=fmt(r.amount);
      detail.textContent='Gốc '+fmt(r.principal)+' · Lãi/phí '+fmt(r.fee)+' · Còn '+fmt(r.left)+
        (plan.outsidePrincipal?' trong lịch · Tổng dư nợ '+fmt(r.left+plan.outsidePrincipal):'')+
        (r.receipt?' · Đã ghi '+dateLabel(r.receipt.date):r.date<today?' · Quá hạn':'');
      if(r===focus)li.setAttribute('aria-current','true');
      li.append(date,paid,detail);el('rows').append(li);
    }
  }
}

export function attachPlanEntry(content,d,getSession){
  const entry=button(d.installment?'Xem lịch trả góp':'Chuyển thành trả góp','card-plan-entry',()=>{
    const current=getSession();if(!current)return;
    const {source,today}=current;
    const card=source.debts.find(c=>c.id===d.id);
    if(!card||card.type!=='td'||card.used!==d.used&&!d.installment||
      (card.installment?.id||null)!==(d.installment?.id||null)){
      showToast('Thẻ đã thay đổi. Mở lại để xem số liệu mới.');return;
    }
    const paid=source.ticks[today.slice(0,7)]?.[card.id];
    session={...current,id:card.id,card,planId:card.installment?.id||crypto.randomUUID(),
      stage:card.installment?'saved':'edit',partial:false,months:0,day:0};
    text('name',catalog.cardDisplayName?.(card)||card.name);
    const badge=content.querySelector('.wa-mark');
    el('mark').replaceChildren(...(badge?[badge.cloneNode(true)]:[]));
    el('first').value='';
    const next=new Date(today+'T00:00:00Z');next.setUTCMonth(next.getUTCMonth()+1,1);
    el('first').min=paid?next.toISOString().slice(0,10):today;
    el('custom').value='';
    for(const id of ['portion','monthly']){el(id).value='';fmtInput(el(id));}
    draw();
    window.closeModal(current.fromEdit?'modal-debt':'modal-debt-detail');
    modal.classList.add('open');top();
  });
  entry.setAttribute('aria-haspopup','dialog');
  entry.setAttribute('aria-controls',modal.id);
  content.append(entry);
}

if(modal){
  for(const id of ['whole','partial']){
    el(id).onclick=()=>{
      if(session?.stage!=='edit')return;
      session.partial=id==='partial';draw();
      if(session.partial)el('portion').focus({preventScroll:true});
    };
  }
  for(const n of [3,6,9,12]){
    const b=button(n+' kỳ','cm-term',()=>{if(session){session.months=n;el('custom').value='';draw();}});
    b.dataset.months=n;el('terms').insertBefore(b,el('custom-label'));
  }
  modal.addEventListener('input',e=>{
    if(!session||e.isComposing||session.stage!=='edit')return;
    if(e.target===el('monthly')||e.target===el('portion'))fmtInput(e.target,e);
    if(e.target===el('custom'))session.months=/^\d+$/.test(e.target.value)?Number(e.target.value):0;
    if(e.target===el('first'))session.day=Number(e.target.value.slice(-2));
    draw();
  });
  el('close').onclick=()=>window.closeModal(modal.id);
  el('back').onclick=back;
  new MutationObserver(()=>{if(!modal.classList.contains('open'))reset();}).observe(modal,{attributes:true,attributeFilter:['class']});
}
