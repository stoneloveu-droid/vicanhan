import { escapeHTML } from './finance.js?v=85755ee894e4';
// ── ui-utils.js ──────────────────────────────────────────────
// DOM helpers, format inputs, toast, confirmAction, modals,
// theme/accent, month picker, sync badge
// Không import state — nhận dữ liệu qua tham số hoặc từ window.*
// ─────────────────────────────────────────────────────────────

import { fmt, fmtNoUnit } from "./calc.js?v=85755ee894e4";

// ── FORMAT INPUT ──────────────────────────────────────────────
// Whole Vietnamese đồng. Never guess the meaning of a pasted suffix,
// sign, fractional amount or malformed grouping by discarding characters.
export function parseDong(value){
  const text=String(value??'').trim();
  if(!text)return 0;
  const match=text.match(/^(\d+|[1-9]\d{0,2}(?:\.\d{3})+|[1-9]\d{0,2}(?:[ \u00a0\u202f]\d{3})+)(?:,00?)?(?:\s*(?:₫|đ|vnd))?$/iu);
  if(!match)return NaN;
  const amount=Number(match[1].replace(/[.\s]/g,''));
  return Number.isSafeInteger(amount)?amount:NaN;
}
function amountFeedback(el,num){
  const valid=Number.isSafeInteger(num);
  el.setAttribute('aria-invalid',String(!valid));
  el.dataset.raw=valid?String(num):'';
  const errorId=el.id+'-error';
  let hint=document.getElementById(errorId);
  if(!valid&&!hint){
    hint=document.createElement('small');
    hint.id=errorId;hint.className='amount-error';hint.setAttribute('role','alert');
    hint.textContent='Nhập số tiền đồng, ví dụ 50.000. Không dùng 50k hoặc số lẻ.';
    el.after(hint);el.setAttribute('aria-describedby',errorId);
  }
  if(hint)hint.hidden=valid;
  if(el.id==='txn-amount'){
    const save=document.getElementById('txn-save');
    if(save){save.disabled=!valid;save.textContent=num>0?'Lưu '+fmt(num):'Lưu';}
  }
}
export function fmtInput(el,event){
  if(event?.isComposing)return;
  const text=el.value;
  const tail=text.slice(el.selectionStart??text.length).replace(/\D/g,'').length;
  // A single digit/backspace can shift the grouping inserted by our formatter
  // (1.234 + 5 -> 1.2345). A paste must pass the strict parser as a whole.
  const single=event?.inputType==='insertText'&&/^\d$/.test(event.data);
  const deleting=event?.inputType?.startsWith('delete');
  const regroup=(single||deleting)&&el.dataset.raw&&/^[\d.]+$/.test(text);
  const num=parseDong(regroup?text.replace(/\./g,''):text);
  amountFeedback(el,num);
  // Keep an explicitly typed decimal suffix visible while the user edits it.
  if(!Number.isSafeInteger(num)||(text.includes(',')&&event?.inputType==='insertText'))return;
  el.value=text.trim()?fmtNoUnit(num):'';
  if(regroup&&tail&&el.setSelectionRange){
    let pos=el.value.length,remaining=tail;
    while(pos>0&&remaining>0)if(/\d/.test(el.value[--pos]))remaining--;
    el.setSelectionRange(pos,pos);
  }
}
export function getInputVal(id){
  const el=document.getElementById(id);
  return el?parseDong(el.value):0;
}
export function setInputFmt(id,val){
  const el=document.getElementById(id);
  if(!el)return;
  const n=Math.round(Number(val)||0);
  el.value=n||id==='bn-amount'?fmtNoUnit(n):'';
  amountFeedback(el,n);
}
// Expose cho oninput/onchange trong HTML
window.fmtInput = fmtInput;

// ── TOAST ─────────────────────────────────────────────────────
let toastTimer;
export function showToast(msg){
  const t=document.getElementById('toast');
  t.textContent=msg;
  t.classList.add('show');
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),4200);
}

// ── CONFIRM ACTION ────────────────────────────────────────────
export function confirmAction(msg, onOk){
  const overlay=document.createElement('div');
  overlay.style='position:fixed;inset:0;background:rgba(0,0,0,.72);backdrop-filter:blur(14px);z-index:500;display:flex;align-items:flex-end;justify-content:center';
  overlay.innerHTML=`<div style="background:var(--card2);border:1px solid var(--border);border-radius:28px 28px 0 0;width:100%;max-width:430px;padding:24px 20px calc(env(safe-area-inset-bottom,0px)+24px)">
    <div style="font-size:15px;font-weight:800;text-align:center;margin-bottom:18px">${escapeHTML(msg)}</div>
    <div style="display:flex;gap:10px">
      <button id="ca-cancel" style="flex:1;padding:14px;border:1px solid var(--border);border-radius:14px;background:var(--card);color:var(--sub);font-family:'Mulish',sans-serif;font-size:14px;font-weight:800;cursor:pointer">Huỷ</button>
      <button id="ca-ok" style="flex:2;padding:14px;border:none;border-radius:14px;background:var(--red);color:#fff;font-family:'Mulish',sans-serif;font-size:14px;font-weight:800;cursor:pointer">Xác nhận</button>
    </div>
  </div>`;
  document.body.appendChild(overlay);
  overlay.querySelector('#ca-cancel').onclick=()=>overlay.remove();
  overlay.querySelector('#ca-ok').onclick=async()=>{overlay.remove();try{await onOk();}catch(e){console.error(e);showToast(e.message||'Chưa lưu được. Vui lòng thử lại.');}};
}

// ── MODAL ─────────────────────────────────────────────────────
window.closeModal=id=>{
  if(id==='modal-debt'&&document.getElementById('bank-picker')?.open)document.getElementById('bank-picker').close();
  document.getElementById(id)?.classList.remove('open');
};
window.closeMBg=(id,e)=>{if(e.target===document.getElementById(id)) window.closeModal(id);};

// ── SYNC BADGE ────────────────────────────────────────────────
export function setSyncBadge(cls,txt){
  const badge=document.getElementById('sync-badge');
  const dot=(badge&&badge.querySelector('.sync-dot'))||document.querySelector('.sync-badge .sync-dot')||document.getElementById('sync-dot');
  if(!dot) return;
  dot.className='sync-dot'+' '+cls;
  if(badge){badge.title=txt;badge.setAttribute('aria-label',txt);}
  const status=document.getElementById('sync-status-text');if(status)status.textContent=txt;
}

// ── THEME ─────────────────────────────────────────────────────
let currentTheme='dark';

export function initTheme(){
  const saved=localStorage.getItem('vn_theme')||'dark';
  setTheme(saved);
}
export function setTheme(t){
  currentTheme=t;
  const attr=t==='dark'?'':t;
  document.documentElement.setAttribute('data-theme',attr);
  localStorage.setItem('vn_theme',t);
  const tog=document.getElementById('dark-mode-toggle');
  if(tog) tog.checked=(t==='dark'||t==='amoled');
}
export function getCurrentTheme(){ return currentTheme; }
window.setTheme=setTheme;
window.toggleDarkMode=function(on){
  setTheme(on?'dark':'light');
};

// ── ACCENT ────────────────────────────────────────────────────
const ACCENTS={lime:'Lime',blue:'Xanh dương',green:'Xanh ngọc',orange:'Cam',purple:'Tím'};
window.setAccent=function(name){
  if(!Object.hasOwn(ACCENTS,name))return;
  document.documentElement.dataset.accent=name;
  localStorage.setItem('vn_accent',name);
  const sub=document.getElementById('theme-sub');
  if(sub) sub.textContent=ACCENTS[name];
  document.querySelectorAll('.tp-btn').forEach(b=>{
    const selected=b.dataset.swatch===name;
    b.classList.toggle('active',selected);
    b.setAttribute('aria-pressed',String(selected));
  });
  window.closeModal('modal-theme');
};
export function initAccent(){
  const saved=localStorage.getItem('vn_accent')||'green';
  window.setAccent(Object.hasOwn(ACCENTS,saved)?saved:'green');
}

// ── MONTH PICKER ──────────────────────────────────────────────
let pickerYear=new Date().getFullYear();
Object.defineProperty(window,'pickerYear',{get(){return pickerYear;},set(v){pickerYear=v;}});

// onPickMonth được set từ app.js để tránh circular dependency
let _onPickMonth=null;
export function setOnPickMonth(fn){ _onPickMonth=fn; }

window.openMonthPicker=function(currentMonth){
  pickerYear=parseInt(currentMonth.split('-')[0]);
  renderMonthPickerInternal(currentMonth);
  document.getElementById('modal-month').classList.add('open');
};
window.renderMonthPicker=function(){
  // currentMonth được truyền từ app qua window.currentMonthForPicker
  renderMonthPickerInternal(window.currentMonthForPicker||'');
};
function renderMonthPickerInternal(currentMonth){
  const yr=pickerYear;
  document.getElementById('mp-title').textContent=`Chọn tháng — ${yr}`;
  const grid=document.getElementById('mp-grid');grid.innerHTML='';
  const nav=document.createElement('div');
  nav.style='grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;margin-bottom:4px';
  nav.innerHTML=`<button onclick="window.pickerYear--;window.renderMonthPicker()" style="background:var(--card);border:1px solid var(--border);border-radius:10px;padding:7px 16px;color:var(--text);font-family:'Mulish',sans-serif;font-size:13px;font-weight:800;cursor:pointer">◀ ${yr-1}</button>
    <span style="font-size:13px;font-weight:900">${yr}</span>
    <button onclick="window.pickerYear++;window.renderMonthPicker()" style="background:var(--card);border:1px solid var(--border);border-radius:10px;padding:7px 16px;color:var(--text);font-family:'Mulish',sans-serif;font-size:13px;font-weight:800;cursor:pointer">${yr+1} ▶</button>`;
  grid.appendChild(nav);
  for(let m=1;m<=12;m++){
    const key=`${yr}-${String(m).padStart(2,'0')}`;
    const b=document.createElement('div');
    b.className='mpbtn'+(key===currentMonth?' active':'');
    b.textContent=`T${m}`;
    b.onclick=()=>{
      window.closeModal('modal-month');
      if(_onPickMonth) _onPickMonth(key);
    };
    grid.appendChild(b);
  }
}
