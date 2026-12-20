import { assetKinds, validAsset, renderAssets } from './assets.js?v=55b00c8ab85e';
import { cardBanks, isBankCode, automaticCardName, cardDisplayName, cardMode, validRollover, feeRate } from './bank-catalog.js?v=55b00c8ab85e';
import { bankMark, buildWalletFace, identity } from './wallet-ui.js?v=55b00c8ab85e';
import { changeCardPlan, assertPlanLedger, projectCardPlans } from './card-math.js?v=55b00c8ab85e';
import { attachPlanEntry, clearPlanSheet } from './card-plan.js?v=55b00c8ab85e';
import { MAX_FILE_BYTES, writeBackup, readBackup } from './backup.js?v=55b00c8ab85e';
import { applySchedule, scheduleKey } from './schedule.js?v=55b00c8ab85e';
import { normalizeData } from './data-schema.js?v=55b00c8ab85e';
// ── app.js ────────────────────────────────────────────────────
// State trung tâm, Firebase sync, auth, business logic,
// tất cả window.* event handlers
// ─────────────────────────────────────────────────────────────

import { equal, isPaymentMonth, isDebtActive, recurringForMonth, plansForMonth, isRecurringPlan, changePlan, monthlyEntries, balanceSummary, accountEntries, planRemaining, monthSummary, paymentAmount, mergeState, escapeHTML, localDate, balanceEntries, recordedEntries } from './finance.js?v=55b00c8ab85e';
import './experience.js?v=55b00c8ab85e';
import { renderBalanceBook } from './notebook-ui.js?v=55b00c8ab85e';
import { auth, db, doc, onSnapshot, runTransaction, getDoc, linkWithPopup,
         GoogleAuthProvider, signInWithPopup, signInAnonymously,
         onAuthStateChanged, signOut } from "./firebase.js?v=55b00c8ab85e";
import { fmt, fmtNoUnit, getML,
         tcCurrentPayment, tcBalance, tcGetMonthly, tcGetDebt,
         tcTotalInterest, tcPaymentAtTerm, tcScheduleTable } from "./calc.js?v=55b00c8ab85e";
import { fmtInput, getInputVal, setInputFmt,
         showToast, confirmAction, setSyncBadge,
         initTheme, setTheme, getCurrentTheme, initAccent,
         setOnPickMonth } from "./ui-utils.js?v=55b00c8ab85e";
import { renderHome, renderPaid, renderCards, renderTxnPage,
         renderSavingList, renderSettings, renderTools, renderSchedule,
         renderReport, renderLoanBookList, renderAnalyze } from "./render.js?v=55b00c8ab85e";

// ── DEFAULTS ─────────────────────────────────────────────────
const DEF_DEBTS = [];
const DEF_INCOME  = [];
const DEF_EXPENSE = [];
const SUGGEST_IN  = ['Thưởng','Freelance','Bán đồ','Hoàn tiền','Thu nợ','Lãi tiết kiệm','Quà tặng','Khác'];
const SUGGEST_OUT = ['Ăn uống','Di chuyển','Mua sắm','Y tế','Sửa chữa','Giải trí','Học phí','Điện nước','Khác'];

// ── STATE ─────────────────────────────────────────────────────
let debts=[], income=[], expense=[], ticks={};
let txns={}, savings=[], loanBook=[], walletBase=0, lastAutoMonth='';
let assets=[], activeAsset=null;
let balanceNotes=null, monthlyPlans={}, recurringPlans={};
let currentMonth='', currentFilter='all', openDetail=null;
let editDebtId=null, editFinId=null, finMode='income';
let editTxnId=null, txnType='out';
let editLoanId=null;
let uid=null, unsubSnap=null;
let walletHidden=false;
let showAllTxnsFlag=false;
let txnSearch='', txnTypeFilter='all';
let isSavingToFirestore=false;
let loaded=false, baseline=null, pendingSnapshot=null;
let automation=null;
const emptyData=()=>({debts:[],income:[],expense:[],ticks:{},txns:{},savings:[],loanBook:[],walletBase:0,lastAutoMonth:'',automation:null,balanceNotes:null,monthlyPlans:{},recurringPlans:{}});
function persisted(){return {...(assets.length?{assets}:{}),debts,income,expense,ticks,txns,savings,loanBook,walletBase,lastAutoMonth,automation,balanceNotes,monthlyPlans,recurringPlans};}
function applyData(data){ ({assets=[],debts,income,expense,ticks,txns,savings,loanBook,walletBase,lastAutoMonth,automation,balanceNotes,monthlyPlans,recurringPlans}=applySchedule(normalizeData({...emptyData(),...data}))); }

let onboardingStep=1;
let currentPage = 'home'; // track trang đang hiển thị

function clone(x){return JSON.parse(JSON.stringify(x));}
function initMonth(){
  const n=new Date();
  currentMonth=`${n.getFullYear()}-${String(n.getMonth()+1).padStart(2,'0')}`;
}

// Cho ui-utils biết tháng hiện tại (month picker cần)
function syncMonthForPicker(){
  window.currentMonthForPicker=currentMonth;
}

// ── FIRESTORE ─────────────────────────────────────────────────
function userDoc(){return doc(db,'users',uid);}

function startRealtimeSync(){
  if(unsubSnap) unsubSnap();
  loaded=false;
  const sessionUid=uid;
  unsubSnap=onSnapshot(userDoc(),(snap)=>{
    if(uid!==sessionUid) return;
    if(loaded&&isSavingToFirestore){pendingSnapshot=snap;return;}
    applyData(snap.exists()?snap.data():emptyData());
    const first=!loaded;
    baseline=clone(persisted());loaded=true;
    setSyncBadge('synced','Đã đồng bộ');
    if(first){
      // Never paint a zero balance or start the 3D scene before this user's ledger.
      document.getElementById('bnav').style.display='flex';
      switchPage('home');updateDebtNavBadge();
      window.walletBoot.done();
    }else renderAll();
    if(!snap.exists()&&!window._onboardingDone) openOnboarding();
    if(snap.exists()&&automation?.enabled&&(snap.data()?.automation?.lastRun!==localDate()||snap.data()?.automation?.debtHistoryVersion!==2))saveToFirestore().catch(e=>showToast(e.message));
  },e=>{
    if(uid!==sessionUid)return;
    setSyncBadge('error','Không thể tải dữ liệu');
    if(!loaded)window.walletBoot.problem('Chưa tải được dữ liệu. Kiểm tra kết nối.');
    else showToast('Không thể tải dữ liệu. Kiểm tra kết nối rồi thử lại.');
    console.error(e);
  });
}
// A realtime snapshot can replace baseline while a form is still open.
// Compare the original record both before mutation and inside every transaction retry.
const edits=new Map();
function captureEdit(key,select){
  const owner=uid, month=currentMonth, original=structuredClone(select(persisted()));
  const verify=state=>{
    if(owner!==uid||month!==currentMonth||!equal(select(state),original)){
      throw new Error('Dữ liệu đã thay đổi hoặc bị xóa. Đóng và mở lại để xem bản mới.');
    }
  };
  edits.set(key,verify);
}
function guardEdit(key,id){
  if(!id)return;
  const verify=edits.get(key);
  if(!verify)throw new Error('Vui lòng mở lại để xem dữ liệu mới.');
  verify(persisted());return verify;
}
async function saveToFirestore({verify,replace}={}){
  if(!uid||!loaded) throw new Error('Chờ dữ liệu tải xong trước khi lưu.');
  if(isSavingToFirestore) throw new Error('Đang lưu thay đổi trước đó.');
  const ref=userDoc(), sessionUid=uid;
  const before=clone(baseline), desired=replace||applySchedule(clone(persisted()));
  isSavingToFirestore=true; pendingSnapshot=null;
  document.body.classList.add('saving');setSyncBadge('syncing','Đang lưu…');
  try{
    const saved=await runTransaction(db,async transaction=>{
      const snap=await transaction.get(ref);
      const remote=applySchedule(normalizeData({...emptyData(),...(snap.exists()?snap.data():{})}));
      if(uid!==sessionUid)throw new Error('Đã đổi tài khoản. Vui lòng thử lại.');
      verify?.(remote);
      const result=replace||mergeState(before,desired,remote);
      assertPlanLedger(result);
      transaction.set(ref,result);return result;
    });
    if(uid===sessionUid){applyData(saved);baseline=clone(persisted());setSyncBadge('synced','Đã đồng bộ');}
  }catch(e){
    pendingSnapshot=null;
    if(uid===sessionUid){
      applyData(before);
      try{const fresh=await getDoc(ref);applyData(fresh.exists()?fresh.data():emptyData());baseline=clone(persisted());}catch{}
      renderAll();setSyncBadge('error','Chưa lưu được');
    }
    throw e;
  }finally{
    isSavingToFirestore=false;document.body.classList.remove('saving');
    if(pendingSnapshot&&uid===sessionUid){applyData(pendingSnapshot.exists()?pendingSnapshot.data():emptyData());baseline=clone(persisted());renderAll();}
    pendingSnapshot=null;
  }
}
// ── AUTH ──────────────────────────────────────────────────────
window.signInGoogle=function(){
  const provider=new GoogleAuthProvider();
  provider.setCustomParameters({prompt:'select_account'});
  const login=auth.currentUser?.isAnonymous?linkWithPopup(auth.currentUser,provider):signInWithPopup(auth,provider);
  login.catch(e=>{
    console.error('Google sign-in:',e.code,e.message);
    if(e.code==='auth/credential-already-in-use'){
      showToast('Google này đã có ví riêng. Hãy xuất JSON ví khách trước khi đăng xuất để chuyển tài khoản.');
    } else if(e.code==='auth/popup-blocked'){
      showToast('⚠️ Popup bị chặn — cho phép popup từ trang này');
    } else if(e.code==='auth/popup-closed-by-user'||e.code==='auth/cancelled-popup-request'){
      // user tự đóng
    } else {
      showToast('⚠️ '+e.code);
    }
  });
};
window.signInAnon=function(){
  // UX FIX: cảnh báo mất dữ liệu khi dùng ẩn danh
  confirmAction(
    'Dữ liệu ẩn danh sẽ mất nếu xoá app hoặc đổi thiết bị. Tiếp tục không đăng nhập?',
    ()=>signInAnonymously(auth).catch(e=>{
      console.error('Anon sign-in:',e.code,e.message);
      showToast('⚠️ Lỗi kết nối: '+e.code);
    })
  );
};
window.doSignOut=function(){
  confirmAction('Đăng xuất khỏi tài khoản?',async()=>{
    if(unsubSnap){unsubSnap();unsubSnap=null;}
    await signOut(auth);
  });
};

window.walletBoot.wait('Đang kiểm tra đăng nhập…');
onAuthStateChanged(auth,async(user)=>{
  const authPage=document.getElementById('auth-page');
  const bnav    =document.getElementById('bnav');
  if(uid!==user?.uid){edits.clear();clearPlanSheet();}
  if(user){
    if(uid!==user.uid){applyData(emptyData());baseline=null;loaded=false;window._onboardingDone=false;}
    uid=user.uid;
    const name =user.displayName||(user.isAnonymous?'Ẩn danh (chưa đăng nhập)':'Người dùng');
    const email=user.email||(user.isAnonymous?'Ví khách · liên kết Google để giữ quyền truy cập':'—');
    ['acc-name','acc-name2'].forEach(id=>{const el=document.getElementById(id);if(el)el.textContent=name;});
    ['acc-email','acc-email-sub'].forEach(id=>{const el=document.getElementById(id);if(el)el.textContent=email;});
    // Hiện/ẩn nút đăng nhập cho user ẩn danh
    const anonBtn=document.getElementById('anon-login-btn');
    if(anonBtn) anonBtn.style.display=user.isAnonymous?'block':'none';
    const _setAvatar=(id)=>{
      const el=document.getElementById(id);if(!el)return;
      if(!user.isAnonymous&&user.displayName){
        const ini=user.displayName.split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase();
        el.dataset.initials=ini;el.classList.add('has-initials');el.textContent='';
      } else {
        el.textContent=user.isAnonymous?'🔓':'👤';el.classList.remove('has-initials');delete el.dataset.initials;
      }
    };
    _setAvatar('sett-dd-avatar');
    setGoogleAvatar(user);
    // A profile refresh for the same signed-in user must not close the current page.
    if(loaded&&unsubSnap)return;
    authPage.classList.remove('active');
    bnav.style.display='none';
    document.querySelectorAll('.page.active').forEach(p=>p.classList.remove('active'));
    window.walletBoot.wait('Đang tải dữ liệu Ví…');
    initMonth();syncMonthForPicker();
    setSyncBadge('syncing','Đang đồng bộ…');
    startRealtimeSync();
  } else {
    uid=null;loaded=false;baseline=null;applyData(emptyData());
    document.querySelectorAll('.modal-bg.open,.onboarding-overlay.open').forEach(el=>el.classList.remove('open'));
    if(unsubSnap){unsubSnap();unsubSnap=null;}
    window.walletBoot.done();
    bnav.style.display='none';
    document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
    authPage.classList.add('active');
  }
},()=>window.walletBoot.problem('Không thể xác minh phiên đăng nhập.'));

// ── RENDER ALL ────────────────────────────────────────────────
function getState(){
  const {managed,marks}=projectCardPlans(debts,ticks,currentMonth);
  return {debts:managed.filter(d=>isPaymentMonth(d,currentMonth)||marks[d.id]),managedDebts:managed,...plansForMonth({debts,income,expense,monthlyPlans,recurringPlans},currentMonth),recurring:recurringForMonth({income,expense,recurringPlans},currentMonth),ticks:{...ticks,[currentMonth]:marks},txns,savings,loanBook,walletBase,automation,balanceNotes,
          walletHidden,currentMonth,currentFilter,
          currentTheme:getCurrentTheme(),showAllTxnsFlag,txnSearch,txnTypeFilter};
}

// ── ONBOARDING ────────────────────────────────────────────────
function showOnboardingStep(step){
  onboardingStep=step;
  const overlay=document.getElementById('onboarding-overlay');
  if(!overlay) return;
  overlay.classList.add('open');
  overlay.querySelectorAll('.ob-step').forEach(el=>el.classList.toggle('active',Number(el.dataset.step)===step));
  overlay.querySelectorAll('.ob-dot').forEach(el=>el.classList.toggle('active',Number(el.dataset.step)===step));
}
function openOnboarding(){
  showOnboardingStep(1);
  requestAnimationFrame(()=>requestAnimationFrame(()=>document.getElementById('ob-income-amount')?.focus()));
}
function readOnboardingAmount(id){
  const amount=getInputVal(id);
  if(!Number.isFinite(amount))showToast('Kiểm tra định dạng số tiền, ví dụ 50.000đ.');
  return amount;
}
window.nextOnboarding=function(){
  if(onboardingStep===1){
    const amount=readOnboardingAmount('ob-income-amount');
    if(!Number.isFinite(amount))return;

    const name=document.getElementById('ob-income-name')?.value.trim()||'Thu nhập hàng tháng';
    income=amount?[{id:'ob-inc',name,amount,note:'Dự kiến hàng tháng'}]:[];
    showOnboardingStep(2);
    return;
  }
  if(onboardingStep===2){
    const amount=readOnboardingAmount('ob-expense-amount');
    if(!Number.isFinite(amount))return;
    const name=document.getElementById('ob-expense-name')?.value.trim()||'Chi phí cố định';
    expense=amount?[{id:'ob-exp',name,amount,note:'Cố định'}]:[];
    showOnboardingStep(3);
  }
};
window.skipOnboardingStep=function(){
  if(onboardingStep===1){income=[];showOnboardingStep(2);return;}
  if(onboardingStep===2){
    expense=[];
    showOnboardingStep(3);
    return;
  }
  if(onboardingStep===3){setInputFmt('ob-wallet-amount',0);window.finishOnboarding();}
};
window.loginFromOnboarding=async function(){
  await saveToFirestore();
  window._onboardingDone=true; // ngăn openOnboarding chạy lại sau auth
  const ov=document.getElementById('onboarding-overlay');
  if(ov) ov.classList.remove('open');
  window.signInGoogle();
};
window.finishOnboarding=async function(){
  const initialAmount=readOnboardingAmount('ob-wallet-amount');
  if(!Number.isFinite(initialAmount))return;
  window._onboardingDone=true;
  if(initialAmount>0)balanceNotes=[{id:'bn-'+crypto.randomUUID(),name:'Số dư',accountId:'main',kind:'other',amount:initialAmount,date:localDate(),note:''}];
  monthlyPlans[currentMonth]={income:clone(income),expense:clone(expense)};
  await saveToFirestore();
  document.getElementById('onboarding-overlay')?.classList.remove('open');
  renderAll();
  showToast('✓ Đã thiết lập ví');
};

function renderPage(name,s){
  switch(name){
    case 'home':return renderHome(s);
    case 'paid':return renderPaid(s);
    case 'txn':return renderTxnPage(s);
    case 'settings':case 'finance':case 'monthly':return renderSettings(s,name);
    case 'report':renderTools(s);document.getElementById('asset-eye').textContent=walletHidden?'Hiện số tiền':'Ẩn số tiền';if(walletHidden){document.getElementById('saving-total').textContent='••••••';document.getElementById('saving-hist').replaceChildren();}renderAssets({assets,cash:balanceSummary(balanceNotes,walletBase,txns,localDate()).total,hidden:walletHidden,format:fmt,onEdit:openAsset});return;
    case 'tool-loanbook':return renderLoanBookList(s.loanBook||[]);
    case 'tool-schedule':return renderSchedulePage(s);
    case 'tool-analyze':return renderAnalyzePage(s);
    case 'month-report':return renderReport(s);
  }
}
function renderAll(){
  renderPage(currentPage,getState());
  updateDebtNavBadge();
  document.dispatchEvent(new Event('wallet:render'));
}

// ── SWITCH PAGE ───────────────────────────────────────────────
window.switchPage=function(name){
  const nextPage=document.getElementById('page-'+name);
  if(!nextPage||name===currentPage&&nextPage.classList.contains('active'))return;
  if(name==='paid'){if(currentMonth!==localDate().slice(0,7))showToast('Đang mở các khoản nợ của tháng hiện tại');currentMonth=localDate().slice(0,7);syncMonthForPicker();}
  currentPage = name;document.body.dataset.page=name;
  document.querySelector('.page.active')?.classList.remove('active');
  document.querySelector('#bnav .ni.active')?.classList.remove('active');
  document.querySelector('#bnav .ni[aria-current="page"]')?.removeAttribute('aria-current');
  nextPage.classList.add('active');
  // nav highlight: tool sub-pages → highlight report tab
  const navName=['tool-loanbook','tool-interest','tool-saving-calc','tool-schedule','tool-analyze'].includes(name)?'report':['monthly','month-report'].includes(name)?'txn':name==='finance'?'settings':name;
  const activeNav=document.getElementById('nav-'+navName);
  activeNav?.classList.add('active');activeNav?.setAttribute('aria-current','page');
  openDetail=null;showAllTxnsFlag=false;
  // Reset txn search khi rời tab
  txnSearch='';txnTypeFilter='all';
  const _tsEl=document.getElementById('txn-search');
  const _tfEl=document.getElementById('txn-type-filter');
  if(_tsEl) _tsEl.value='';
  if(_tfEl) _tfEl.value='all';
  renderPage(name,getState());
  document.dispatchEvent(new Event('wallet:render'));
};

// ── CARD INTERACTIONS — mở modal chi tiết ────────────────────
function planSession(id,fromEdit=false){
  const owner=uid, today=localDate(), selected=currentMonth, source=structuredClone(persisted());
  const verify=state=>{
    if(owner!==uid||selected!==currentMonth||selected!==today.slice(0,7)||localDate()!==today||!equal(source,state))
      throw Error('Ví đã thay đổi. Đóng và mở lại thẻ trước khi xác nhận.');
  };
  return {
    source,today,fromEdit,selected,
    commit:async action=>{
      verify(persisted());
      const replace=changeCardPlan(source,id,action,today);
      await saveToFirestore({verify,replace});
      if(uid!==owner)return;
      renderAll();window.closeModal('modal-card-plan');
      if(fromEdit)window.openDebtEdit(id);else window.tapTop(id);
      showToast(action.kind==='start'?'Đã lưu lịch trả góp trong Ví. Chưa ghi chi.':
        action.kind==='record'?'Đã ghi trả kỳ trong Ví.':action.kind==='undo'?'Đã hoàn tác kỳ vừa ghi.':'Đã hủy lịch trả góp.');
    }
  };
}

function trackingDetails(card){
  const mode=cardMode(card);
  if(mode==='installment'&&card.installment.outsidePrincipal>0){
    return `<p class="wa-track-hint">Còn ${fmt(card.installment.outsidePrincipal)} ngoài trả góp, chưa có lịch trả riêng.</p>`;
  }
  if(mode!=='rollover')return '';
  const r=card.rollover;
  return `<section class="wa-track-detail" aria-label="Đáo hạn tài chính">
    <div class="wa-roll-info">Số tiền đáo hạn <strong>${fmt(r.amount)}</strong></div>
    <div class="wa-roll-info">Phí dịch vụ <strong>${fmt(r.fee)} · ${feeRate(r)}</strong></div>
    <p class="wa-track-hint">Lịch tính ${fmt(card.monthly)}/tháng. Không cộng thêm phí hay trừ vào gốc.</p>
  </section>`;
}

window.tapTop=function(id){
  const {managed,marks:ms}=projectCardPlans(debts,ticks,currentMonth);
  const d=managed.find(x=>x.id===id);if(!d)return;
  const paid=!!ms[id];
  const content=document.getElementById('ddetail-content');
  if(!content)return;

  if(d.type==='td'){
    const byPlan=!!d.installment&&!d.legacyPeriod;
    const limit=Number(d.limit||0),used=Number(d.used||0),avail=Math.max(0,limit-used);
    const usedPct=limit?Math.min(100,Math.round(used/limit*100)):0;
    const barColor=usedPct>80?'var(--red)':usedPct>60?'var(--orange)':'var(--accent)';
    content.innerHTML=`

      <div style="font-size:12px;color:var(--sub);font-weight:600;margin-bottom:16px">Ngày TT: ${d.payDay||'—'} · ${paid?'✅ Đã thanh toán':byPlan&&!d.installmentTerm?'Không có kỳ tháng này':'⏳ Chưa thanh toán'}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px">
        <div><div style="font-size:10px;color:var(--sub)">Hạn mức</div><div style="font-size:15px;font-weight:800">${fmt(limit)}</div></div>
        <div><div style="font-size:10px;color:var(--sub)">${byPlan?(d.installment.outsidePrincipal?'Tổng dư nợ còn lại':'Gốc còn theo lịch'):'Đã dùng'}</div><div style="font-size:15px;font-weight:800;color:var(--orange)">${fmt(used)}</div></div>
        <div><div style="font-size:10px;color:var(--sub)">${byPlan?'Hạn mức ước tính còn':'Còn lại'}</div><div style="font-size:15px;font-weight:800;color:var(--accent)">${fmt(avail)}</div></div>
        <div><div style="font-size:10px;color:var(--sub)">${byPlan?'Kỳ tháng này':'Trả tháng này'}</div><div style="font-size:15px;font-weight:800;color:var(--red)">${fmt(paymentAmount(d,ms[id]))}</div></div>
      </div>
      <div style="background:var(--bg);border-radius:8px;overflow:hidden;height:8px;margin-bottom:6px">
        <div style="width:${usedPct}%;height:100%;background:${barColor};border-radius:8px;transition:width .4s"></div>
      </div>
      <div style="font-size:11px;color:var(--sub);font-weight:600;text-align:center">${usedPct}% đã sử dụng</div>
      ${trackingDetails(d)}
      ${d.note?`<div style="margin-top:12px;font-size:12px;color:var(--sub);font-weight:600">📝 ${escapeHTML(d.note)}</div>`:''}`;
  } else {
    const recorded=ms[id];
    const cp=recorded&&typeof recorded==='object'?{monthly:recorded.amount,interest:recorded.interest||0,principal:recorded.principal||0}:tcCurrentPayment(d);
    const bal=tcGetDebt(d);
    const pct=d.totalTerm?Math.round((d.curTerm||0)/d.totalTerm*100):0;
    content.innerHTML=`

      <div style="font-size:12px;color:var(--sub);font-weight:600;margin-bottom:16px">Ngày TT: ${d.payDay||'—'} · ${paid?'✅ Đã thanh toán':'⏳ Chưa thanh toán'}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px">
        <div><div style="font-size:10px;color:var(--sub)">Vốn gốc ban đầu</div><div style="font-size:15px;font-weight:800">${fmt(d.principal||0)}</div></div>
        <div><div style="font-size:10px;color:var(--sub)">Trả tháng này</div><div style="font-size:15px;font-weight:800;color:var(--accent)">${fmt(cp.monthly)}</div></div>
        <div><div style="font-size:10px;color:var(--sub)">Dư nợ còn lại</div><div style="font-size:15px;font-weight:800;color:var(--blue)">${fmt(bal)}</div></div>
        <div><div style="font-size:10px;color:var(--sub)">Lãi tháng này</div><div style="font-size:15px;font-weight:800;color:var(--orange)">${fmt(cp.interest)}</div></div>
        <div><div style="font-size:10px;color:var(--sub)">Trả gốc</div><div style="font-size:15px;font-weight:800;color:var(--green)">${fmt(cp.principal)}</div></div>
        <div><div style="font-size:10px;color:var(--sub)">Tiến độ</div><div style="font-size:15px;font-weight:800">${d.curTerm||0}/${d.totalTerm||0} kỳ</div></div>
        <div style="grid-column:1/-1"><div style="font-size:10px;color:var(--sub)">Hoàn thành</div><div style="font-size:15px;font-weight:800;color:var(--purple)">${pct}%</div></div>
      </div>
      ${d.note?`<div style="margin-top:4px;font-size:12px;color:var(--sub);font-weight:600">📝 ${escapeHTML(d.note)}</div>`:''}
      `;
  }
  const face=buildWalletFace(d,'Dư nợ đang theo dõi',d.type==='td'?Number(d.used)||0:tcGetDebt(d));
  content.prepend(face);
  if(d.type==='td'&&(d.installment||currentMonth===localDate().slice(0,7)&&isDebtActive(d,currentMonth)&&d.used>0&&!d.settled)){
    attachPlanEntry(content,d,()=>planSession(id));
  }
  const controls=document.createElement('div');controls.className='debt-detail-actions';
  const editButton=document.createElement('button');editButton.type='button';editButton.className='note-link dd-edit-debt';
  editButton.textContent=d.type==='td'?'Sửa thẻ':'Sửa khoản vay';
  editButton.onclick=()=>{window.closeModal('modal-debt-detail');window.openDebtEdit(id);};
  controls.append(editButton);content.append(controls);
  if(!d.installment){
    const paymentButton=document.createElement('button');paymentButton.className='note-link';paymentButton.textContent=paid?'Hoàn tác thanh toán':'Đánh dấu đã trả';paymentButton.onclick=()=>{window.closeModal('modal-debt-detail');window.tapCheck(id);};controls.appendChild(paymentButton);
  }
  document.getElementById('modal-debt-detail').classList.add('open');
};

// ── MONTH PICKER CALLBACK ─────────────────────────────────────
setOnPickMonth((key)=>{
  currentMonth=key;
  syncMonthForPicker();
  openDetail=null;
  renderAll();
});

// ── MONTH NAVIGATION ──────────────────────────────────────────
window.returnToThisMonth=function(){
  currentMonth=localDate().slice(0,7);
  syncMonthForPicker();showAllTxnsFlag=false;renderAll();
};
window.shiftMonth=function(delta){
  const [y,m]=currentMonth.split('-').map(Number);
  const d=new Date(y,m-1+delta,1);
  currentMonth=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
  syncMonthForPicker();
  showAllTxnsFlag=false;
  renderAll();
};
window.showMonthlyReport=function(){window.switchPage('month-report');};
document.addEventListener('wallet:report-chart-ready',()=>{if(currentPage==='month-report')renderReport(getState());});
window.showRemainingExpenses=function(){
 const control=document.getElementById('preview-expense-toggle');
 const expanded=control.getAttribute('aria-expanded')!=='true';
 control.setAttribute('aria-expanded',String(expanded));
 document.getElementById('remaining-details').hidden=!expanded;
};
window.openMonthPickerApp=function(){
  window.openMonthPicker(currentMonth);
};

// ── TOOL PAGE RENDERS ─────────────────────────────────────────
function renderSchedulePage(s){renderSchedule(s);}
function renderAnalyzePage(s){
  renderAnalyze(s);
}

window.tapCheck=async function(id){
  const d=debts.find(x=>x.id===id);if(!d)return;
  if(d.installment){window.tapTop(id);return;}
  if(currentMonth!==localDate().slice(0,7)){showToast('Chọn tháng hiện tại để xác nhận thanh toán.');return;}
  const old=ticks[currentMonth]?.[id];
  if(old){
    const entry=(txns[currentMonth]||[]).find(t=>t.id===old.txnId);
    if(entry?.accountId)d.paymentAccountId=entry.accountId;
    undoDebtPayment(id);renderAll();await saveToFirestore();renderAll();showToast('Đã hoàn tác thanh toán');return;
  }
  if(d.settled||!isPaymentMonth(d,currentMonth))return;
  if(d.type==='tc'&&d.disburseDate&&localDate()<d.disburseDate){
    showToast('Khoản vay chưa đến ngày giải ngân.');return;
  }
  const accounts=balanceSummary(balanceNotes,walletBase,txns).accounts;
  const previous=Object.values(txns).flat().filter(t=>t.debtId===id).sort((a,b)=>(b.date||'').localeCompare(a.date||''))[0];
  const preferred='main';
  const account=accounts.find(a=>a.accountId===preferred)||(!preferred&&accounts.length===1?accounts[0]:null);
  if(account){
    const amount=paymentAmount(d);
    if(!Number.isFinite(amount)||amount<=0){showToast('Cập nhật số tiền cần thanh toán trước khi đánh dấu đã trả.');return;}
    const entries=Object.values(txns).flat(),date=localDate();
    balanceNotes=accountEntries(balanceNotes,walletBase).map(n=>Array.isArray(n.includedTxnIds)?n:{...n,includedTxnIds:entries.filter(t=>t.date<=n.date).map(t=>t.id)});
    const t={id:'t-'+crypto.randomUUID(),name:'Trả nợ: '+d.name,amount,type:'out',date,accountId:account.accountId,toAccountId:'',planId:''};
    recordDebtPayment(d,t);
    (txns[currentMonth]||(txns[currentMonth]=[])).push(t);
    renderAll();await saveToFirestore();renderAll();showToast('Đã thanh toán từ '+account.name);return;
  }
  window.editDebtPayment(id);
};
window.editDebtPayment=function(id){
  window.closeModal('modal-debt-detail');
  const d=debts.find(x=>x.id===id);if(!d)return;
  if(d.installment){window.tapTop(id);return;}
  if(currentMonth!==localDate().slice(0,7)){showToast('Chọn tháng hiện tại để xác nhận thanh toán.');return;}
  const old=ticks[currentMonth]?.[id];
  if(old?.txnId){openTxnEdit(old.txnId);return;}
  if(old){showToast('Hoàn tác trước khi ghi lại thanh toán.');return;}
  if(d.settled)return;
  window.openTxnModalType('out');pendingDebtId=id;document.getElementById('txn-modal-title').textContent='Thanh toán nợ';refreshTxnPlans();
  document.getElementById('txn-name').value='Trả nợ: '+d.name;
  setInputFmt('txn-amount',paymentAmount(d));
};
window.filterTab=function(f,el){
  currentFilter=f; openDetail=null;
  document.querySelectorAll('.seg2-btn').forEach(b=>b.classList.remove('active'));
  if(el&&el.classList) el.classList.add('active');
  renderCards(getState());
};


let pendingDebtId=null;
function fillSelect(id,items,placeholder,value=''){
  const el=document.getElementById(id);el.replaceChildren();
  el.add(new Option(placeholder,''));
  for(const item of items)el.add(new Option(item.name,item.id));
  el.value=value;
}
function refreshTxnPlans(value=''){
  const plans=getState()[txnType==='in'?'income':'expense'].filter(p=>!p.debtId||!debts.some(d=>d.id===p.debtId));
  fillSelect('txn-plan',plans,'Ngoài kế hoạch',value);
  document.getElementById('txn-plan-field').hidden=txnType==='transfer'||!!pendingDebtId;
}
window.openPlanPayment=async function(mode,id){
  if(currentMonth>localDate().slice(0,7)){showToast('Chưa đến tháng ghi nhận khoản này.');return;}
  const plan=getState()[mode].find(p=>p.id===id);if(!plan)return;
  if(plan.debtId&&!debts.some(d=>d.id===plan.debtId))return;
  if(!plan.debtId&&planRemaining(plan,monthlyEntries(getState()),mode==='income'?'in':'out')===0){
    const entry=(txns[currentMonth]||[]).filter(t=>t.planId===id&&t.type===(mode==='income'?'in':'out')).at(-1);if(entry){if(automation){automation.skips ||= {};automation.skips[scheduleKey(currentMonth,mode,id)]=true;}txns[currentMonth]=txns[currentMonth].filter(t=>t.id!==entry.id);await saveToFirestore();renderAll();showToast('Đã hoàn tác');return;}return;
  }
  if(mode==='expense'&&plan.debtId&&debts.some(d=>d.id===plan.debtId)){window.tapCheck(plan.debtId);return;}
  window.openTxnModalType(mode==='income'?'in':'out');
  document.getElementById('txn-plan').value=id;
  document.getElementById('txn-name').value=plan.name;
  setInputFmt('txn-amount',planRemaining(plan,recordedEntries(txns[currentMonth]||[]),txnType));
};
window.chooseTxnPlan=function(){
  const plan=getState()[txnType==='in'?'income':'expense'].find(p=>p.id===document.getElementById('txn-plan').value);
  if(plan){document.getElementById('txn-name').value=plan.name;setInputFmt('txn-amount',planRemaining(plan,recordedEntries(txns[currentMonth]||[]).filter(t=>t.id!==editTxnId),txnType));}
};
function recordDebtPayment(d,t){
  const previousTerm=Number(d.curTerm)||0,payment=d.type==='tc'?tcCurrentPayment(d):{principal:0,interest:0};
  t.debtId=d.id;d.paymentAccountId=t.accountId;
  (ticks[currentMonth]||(ticks[currentMonth]={}))[d.id]={amount:t.amount,principal:payment.principal,interest:payment.interest,previousTerm,advanced:d.type==='tc',date:t.date,txnId:t.id};
  if(d.type==='tc'){d.curTerm=Math.min(previousTerm+1,d.totalTerm);d.settled=d.curTerm>=d.totalTerm;}
}
function undoDebtPayment(id){
  if(debts.some(d=>d.id===id&&d.installment))throw Error('Mở lịch trả góp để hoàn tác kỳ mới nhất.');
  if(automation){automation.skips ||= {};automation.skips[scheduleKey(currentMonth,'debt',id)]=true;}
  const marks=ticks[currentMonth]||{},old=marks[id],d=debts.find(x=>x.id===id);
  if(old&&typeof old==='object'&&old.advanced&&d){
    if(Number(d.curTerm)!==old.previousTerm+1)throw Error('Hãy hoàn tác kỳ thanh toán mới nhất trước.');
    d.curTerm=old.previousTerm;d.settled=false;
  }
  txns[currentMonth]=(txns[currentMonth]||[]).filter(t=>t.debtId!==id&&t.id!==old?.txnId);
  delete marks[id];
}

// ── TXN ───────────────────────────────────────────────────────
window.openTxnModal=function(type='out'){
  if(currentMonth>localDate().slice(0,7)){
    // Only a plan is possible. A one-off entry must not repeat each month.
    window.openFinModal(type==='in'?'income':'expense');
    document.getElementById('mf-repeat').value='month';
    return;
  }
  editTxnId=null;
  pendingDebtId=null;
  document.getElementById('txn-name').value='';
  setInputFmt('txn-amount',0);
  document.getElementById('txn-del').style.display='none';
  // Set date mặc định = hôm nay, giới hạn min/max theo tháng đang xem
  const dateEl=document.getElementById('txn-date');
  if(dateEl){
    const today=localDate();
    const [y,m]=currentMonth.split('-');
    const lastDay=new Date(+y,+m,0).getDate();
    dateEl.min=`${currentMonth}-01`;
    dateEl.max=`${currentMonth}-${String(lastDay).padStart(2,'0')}`;
    if(today.startsWith(currentMonth))dateEl.max=today;
    // Nếu tháng hiện tại = tháng đang xem thì default hôm nay, không thì ngày 1
    dateEl.value=today.startsWith(currentMonth)?today:`${currentMonth}-01`;
  }
  setTxnType(type);
  document.getElementById('modal-txn').classList.add('open');

};
function openTxnEdit(id){
  const t=(txns[currentMonth]||[]).find(x=>x.id===id);if(!t)return;
  if(t.debtId&&debts.some(d=>d.id===t.debtId&&d.installment)){window.tapTop(t.debtId);return;}
  if(t.type==='transfer'){showToast('Chuyển nội bộ không làm thay đổi tổng số dư.');return;}
  captureEdit('txn',s=>s.txns[currentMonth]?.find(t=>t.id===id));
  editTxnId=id;
  document.getElementById('txn-name').value=t.name;
  setInputFmt('txn-amount',t.amount);
  document.getElementById('txn-del').style.display='block';
  const dateEl=document.getElementById('txn-date');
  if(dateEl){
    const [y,m]=currentMonth.split('-');
    const lastDay=new Date(+y,+m,0).getDate();
    dateEl.min=`${currentMonth}-01`;
    dateEl.max=`${currentMonth}-${String(lastDay).padStart(2,'0')}`;
    if(localDate().startsWith(currentMonth))dateEl.max=localDate();
    dateEl.value=t.date||`${currentMonth}-01`;
  }
  pendingDebtId=t.debtId||null;
  setTxnType(t.type);
  refreshTxnPlans(t.planId);
  document.getElementById('modal-txn').classList.add('open');
}
// Expose cho render.js dùng
window._openTxnEdit=openTxnEdit;

window.setTxnType=function(t){
  if(t==='transfer'){showToast('Sổ sử dụng một số dư duy nhất.');return;}
  txnType=t;
  document.getElementById('txn-modal-title').textContent=(editTxnId?'Sửa ':'')+(pendingDebtId?'Thanh toán nợ':t==='in'?'Ghi thu':t==='out'?'Ghi chi':'Chuyển tiền');
  document.getElementById('txn-name').placeholder=t==='in'?'Ví dụ: Lương tháng này':t==='out'?'Ví dụ: Ăn trưa':'Ví dụ: Rút tiền mặt';
  document.getElementById('txn-chips').hidden=t==='transfer';
  if(t==='transfer'&&!document.getElementById('txn-name').value)document.getElementById('txn-name').value='Chuyển tiền';
  document.getElementById('tt-in') .className='tt-btn'+(t==='in'?' active-in':'');
  document.getElementById('tt-out').className='tt-btn'+(t==='out'?' active-out':'');
  refreshTxnPlans();
  renderChips();
};
function renderChips(){
  const list=txnType==='in'?SUGGEST_IN:SUGGEST_OUT;
  const wrap=document.getElementById('txn-chips');wrap.innerHTML='';
  list.forEach(s=>{
    const c=document.createElement('button');c.type='button';c.className='chip';c.textContent=s;
    c.onclick=()=>{
      document.getElementById('txn-name').value=s==='Khác'?'':s;
      wrap.querySelectorAll('.chip').forEach(x=>x.classList.remove('sel'));c.classList.add('sel');
      if(s!=='Khác') document.getElementById('txn-amount').focus();
      else document.getElementById('txn-name').focus();
    };
    wrap.appendChild(c);
  });
}
window.saveTxn=async function(){
  const verify=guardEdit('txn',editTxnId);
  const name=document.getElementById('txn-name').value.trim();
  const amount=getInputVal('txn-amount'),txnDate=document.getElementById('txn-date').value;
  const accountId=editTxnId?(txns[currentMonth]||[]).find(t=>t.id===editTxnId)?.accountId??'':'main',toAccountId='';
  const planId=txnType==='transfer'||pendingDebtId?'':document.getElementById('txn-plan').value;
  if(!name||!Number.isFinite(amount)||amount<=0){showToast('Nhập tên và số tiền hợp lệ.');return;}
  if(!validNoteDate(txnDate)||!txnDate.startsWith(currentMonth)||txnDate>localDate()){showToast('Chọn ngày đã phát sinh trong tháng đang xem.');return;}

  const initialEntries=Object.values(txns).flat();
  if(pendingDebtId&&txnType!=='out'){showToast('Thanh toán nợ phải là khoản chi.');return;}
  const list=txns[currentMonth]||(txns[currentMonth]=[]);
  const previous=list.find(t=>t.id===editTxnId);
  if(previous?.debtId&&(txnType!=='out'||amount!==previous.amount)){showToast('Để thay đổi số tiền trả nợ, hãy hoàn tác thanh toán rồi cập nhật khoản nợ.');return;}
  const linkedDebt=debts.find(d=>d.id===(pendingDebtId||previous?.debtId));
  if(linkedDebt?.installment){showToast('Mở lịch trả góp để xem và ghi kỳ.');return;}
  if(linkedDebt?.disburseDate && txnDate<linkedDebt.disburseDate){
    showToast('Ngày trả nợ không thể trước ngày giải ngân.');return;
  }
  const t={...previous,id:previous?.id||'t-'+crypto.randomUUID(),name,amount,type:txnType,date:txnDate,accountId,toAccountId:txnType==='transfer'?toAccountId:'',planId};
  if(pendingDebtId&&!previous){
    const d=debts.find(x=>x.id===pendingDebtId);
    if(!d||d.settled||ticks[currentMonth]?.[d.id]||!isPaymentMonth(d,currentMonth)){showToast('Khoản nợ đã thay đổi. Vui lòng mở lại.');return;}
    if(amount!==paymentAmount(d)){showToast('Nhập đúng số tiền của kỳ thanh toán: '+fmt(paymentAmount(d)));return;}
    recordDebtPayment(d,t);
  }else if(previous?.debtId&&ticks[currentMonth]?.[previous.debtId]){
    Object.assign(ticks[currentMonth][previous.debtId],{amount,date:txnDate});
    const debt=debts.find(d=>d.id===previous.debtId);if(debt)debt.paymentAccountId=accountId;
  }
  balanceNotes=accountEntries(balanceNotes,walletBase).map(n=>Array.isArray(n.includedTxnIds)?n:{...n,includedTxnIds:initialEntries.filter(t=>t.date<=n.date).map(t=>t.id)});
  if(previous)list[list.indexOf(previous)]=t;else list.push(t);
  await saveToFirestore({verify});window.closeModal('modal-txn');renderAll();showToast('Đã lưu giao dịch');
};
window.deleteTxn=function(){
  if(!editTxnId) return;
  confirmAction('Xoá giao dịch này?',async()=>{
    const verify=guardEdit('txn',editTxnId);
    const entry=(txns[currentMonth]||[]).find(x=>x.id===editTxnId);
    if(entry?.scheduleKey&&automation){automation.skips ||= {};automation.skips[entry.scheduleKey]=true;}
    if(entry?.debtId)undoDebtPayment(entry.debtId);
    txns[currentMonth]=(txns[currentMonth]||[]).filter(x=>x.id!==editTxnId);
    await saveToFirestore({verify});window.closeModal('modal-txn');
    renderAll();showToast('🗑 Đã xoá');
  });
};
window.openTxnModalType=type=>window.openTxnModal(type);
window.showAllTxns=()=>{showAllTxnsFlag=true;renderTxnPage(getState());};
window.filterTxnSearch=function(){
  txnSearch=document.getElementById('txn-search')?.value||'';
  txnTypeFilter=document.getElementById('txn-type-filter')?.value||'all';
  renderTxnPage(getState());
};

// ── WALLET / SAVING ───────────────────────────────────────────

let editBalanceId=null, editSavingId=null;
function canShowWallet(){
  if(!walletHidden)return true;
  showToast('Chạm biểu tượng mắt để hiện số tiền trước.');
  return false;
}
window.openBalanceBook=function(){
  if(!canShowWallet())return;
  renderBalanceBook(balanceNotes,walletBase,false,txns);
  document.getElementById('modal-wallet').classList.add('open');
};
window.openBalanceNote=function(id){
  if(!canShowWallet())return;
  captureEdit('balance',s=>[s.balanceNotes,s.txns]);
  editBalanceId=id||null;
  const item=balanceEntries(balanceNotes,walletBase).find(x=>x.id===id);
  setInputFmt('bn-amount',item?.amount??balanceSummary(balanceNotes,walletBase,txns).total);
  document.getElementById('bn-date').value=item?.date||localDate();
  document.getElementById('bn-note').value=item?.note||'';
  document.getElementById('bn-del').style.display=item?'block':'none';
  window.closeModal('modal-wallet');
  document.getElementById('modal-balance-note').classList.add('open');
};
window.saveBalanceNote=async function(){
  const verify=guardEdit('balance',true);
  const name='Số dư';
  const amount=getInputVal('bn-amount'),date=document.getElementById('bn-date').value;
  const kind='other',note=document.getElementById('bn-note').value.trim();
  if(!document.getElementById('bn-amount').value.trim()||!validNoteDate(date)||!Number.isFinite(amount)||amount<0){showToast('Nhập số dư và ngày ghi hợp lệ. Nếu hết tiền, nhập 0.');return;}
  if(date>localDate()){showToast('Ngày cập nhật không được ở tương lai.');return;}
  const entries=clone(accountEntries(balanceNotes,walletBase));
  const item=entries.find(x=>x.id===editBalanceId);
  const id=item?.id||'bn-'+crypto.randomUUID();
  const accountId=item?.accountId||'main';
  const includedTxnIds=item&&item.date===date?item.includedTxnIds:Object.values(txns).flat().filter(t=>t.date<=date).map(t=>t.id);
  const expected=balanceSummary(balanceNotes,walletBase,txns,date).total;
  const update={name,kind,amount,date,note,accountId,adjustment:item?(Number(item.adjustment)||0)+amount-Number(item.amount):amount-expected};
  if(includedTxnIds)update.includedTxnIds=includedTxnIds;
  if(item)Object.assign(item,update);else entries.push({id,...update});
  balanceNotes=entries;
  await saveToFirestore({verify});window.closeModal('modal-balance-note');renderAll();showToast('Đã cập nhật số dư');
};
window.deleteBalanceNote=function(){
  if(!editBalanceId)return;
  confirmAction('Xóa bản cập nhật này? Số dư sẽ hiển thị theo bản cập nhật gần nhất còn lại.',async()=>{
    const verify=guardEdit('balance',true);
    const notes=accountEntries(balanceNotes,walletBase),item=notes.find(x=>x.id===editBalanceId);
    const remaining=notes.filter(x=>x.id!==editBalanceId);

    balanceNotes=remaining;
    await saveToFirestore({verify});window.closeModal('modal-balance-note');renderAll();showToast('Đã xóa bản cập nhật');
  });
};
function validNoteDate(value){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const d=new Date(value+'T12:00:00');
  return Number.isFinite(d.getTime())&&localDate(d)===value;
}
window.toggleWalletVis=function(){walletHidden=!walletHidden;const state=getState();renderHome(state);if(walletHidden)renderReport(state,false);document.getElementById('wallet-eye')?.setAttribute('aria-label',walletHidden?'Hiện số tiền':'Ẩn số tiền');};
window.toggleAssetVis=function(){toggleWalletVis();renderPage('report',getState());};
window.openAsset=function(id=null){
  if(!canShowWallet())return;
  const a=id?assets.find(x=>x.id===id):null;if(id&&!a)return;
  activeAsset=a?.id||null;
  const fid=activeAsset;captureEdit('asset',state=>(state.assets||[]).find(x=>x.id===fid)||null);
  const el=id=>document.getElementById(id);
  el('asset-title').textContent=a?'Sửa tài sản':'Thêm tài sản';
  el('asset-name').value=a?.name||'';el('asset-kind').value=a?.kind||'other';
  setInputFmt('asset-value',a?.amount||0);
  el('asset-date').value=a?.date||localDate();el('asset-date').max=localDate();
  el('asset-delete').style.display=a?'block':'none';
  el('modal-asset').classList.add('open');
};
window.saveAsset=async function(){
  const verify=guardEdit('asset',activeAsset||'new'),v=id=>document.getElementById(id).value;
  const id=activeAsset||'asset-'+crypto.randomUUID();
  const a={id,name:v('asset-name').trim(),kind:v('asset-kind'),amount:getInputVal('asset-value'),date:v('asset-date')};
  if(!v('asset-value').trim()||!validAsset(a)||a.date>localDate()){showToast('Kiểm tra tên, giá trị và ngày định giá.');return;}
  if(activeAsset){assets=assets.map(x=>x.id===id?a:x);}else{assets=[...assets,a];}
  await saveToFirestore({verify});closeModal('modal-asset');renderAll();showToast('Đã lưu tài sản');
};
window.deleteAsset=function(){
  const id=activeAsset;if(!id)return;
  confirmAction('Xóa tài sản này khỏi danh sách? Số dư và giao dịch không thay đổi.',async()=>{
    const verify=guardEdit('asset',id);assets=assets.filter(x=>x.id!==id);
    await saveToFirestore({verify});closeModal('modal-asset');renderAll();showToast('Đã xóa tài sản');
  });
};
window.openSavingModal=function(id){
  if(id)captureEdit('saving',s=>s.savings.find(item=>item.id===id));
  editSavingId=id||null;
  const entry=savings.find(x=>x.id===editSavingId);
  document.getElementById('sv-name').value=entry?.name||'';
  setInputFmt('sv-amount',entry?.amount||0);
  const oldDate=String(entry?.date||'').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  document.getElementById('sv-date').value=entry?.dateISO||(oldDate?oldDate[3]+'-'+oldDate[2].padStart(2,'0')+'-'+oldDate[1].padStart(2,'0'):localDate());
  document.getElementById('modal-saving').classList.add('open');
};
window.saveSaving=async function(){
  const verify=guardEdit('saving',editSavingId);
  const name=document.getElementById('sv-name').value.trim()||'Tiết kiệm';
  const amount=getInputVal('sv-amount'),dateISO=document.getElementById('sv-date').value;
  if(!Number.isFinite(amount)||amount<=0||!validNoteDate(dateISO)){showToast('Nhập số tiền và ngày ghi hợp lệ.');return;}
  const date=new Date(dateISO+'T12:00:00').toLocaleDateString('vi-VN');
  const entry=savings.find(x=>x.id===editSavingId);
  if(entry)Object.assign(entry,{name,amount,date,dateISO});
  else savings.push({id:'sv-'+crypto.randomUUID(),name,amount,date,dateISO});
  await saveToFirestore({verify});window.closeModal('modal-saving');renderAll();
  showToast('Đã lưu ghi chú tiết kiệm');
};
window.deleteSaving=function(id){
  confirmAction('Xóa ghi chú tiết kiệm này?',async()=>{
    savings=savings.filter(x=>x.id!==id);
    await saveToFirestore();renderAll();showToast('Đã xóa ghi chú tiết kiệm');
  });
};
// ── LOAN BOOK ────────────────────────────────────────────────
window.openLoanBookModal=function(id){
  if(id)captureEdit('loan',s=>s.loanBook.find(item=>item.id===id));
  editLoanId=id||null;
  const item=editLoanId?loanBook.find(x=>x.id===editLoanId):null;
  document.getElementById('lb-name').value=item?.name||'';
  setInputFmt('lb-amount',item?.amount||0);
  document.getElementById('lb-note').value=item?.note||'';
  document.getElementById('lb-del').style.display=item?'block':'none';
  document.getElementById('modal-loanbook').classList.add('open');
  requestAnimationFrame(()=>requestAnimationFrame(()=>document.getElementById('lb-name')?.focus()));
};
window.saveLoanBook=async function(){
  const verify=guardEdit('loan',editLoanId);
  const name=document.getElementById('lb-name').value.trim();
  const amount=getInputVal('lb-amount');
  const note=document.getElementById('lb-note').value.trim();
  if(!name){showToast('⚠️ Nhập tên người vay');return;}
  if(!amount){showToast('⚠️ Nhập số tiền');return;}
  if(editLoanId){
    const item=loanBook.find(x=>x.id===editLoanId);
    if(item) Object.assign(item,{name,amount,note});
  } else {
    loanBook.push({id:'lb'+Date.now(),name,amount,note,date:new Date().toLocaleDateString('vi-VN')});
  }
  await saveToFirestore({verify});window.closeModal('modal-loanbook');renderAll();showToast('✓ Đã lưu khoản cho vay');
};
window.deleteLoanBook=function(){
  if(!editLoanId) return;
  confirmAction('Xóa khoản cho vay này?',async()=>{
    const verify=guardEdit('loan',editLoanId);
    loanBook=loanBook.filter(x=>x.id!==editLoanId);
    await saveToFirestore({verify});window.closeModal('modal-loanbook');renderAll();showToast('🗑 Đã xoá');
  });
};
window.toggleLoanCollected=async function(id){
  const item=loanBook.find(x=>x.id===id);if(!item)return;
  item.collected=!item.collected;
  item.collectedDate=item.collected?new Date().toLocaleDateString('vi-VN'):'';
  await saveToFirestore();
  renderAll();
  showToast(item.collected?`✓ Đã thu: ${item.name}`:`↩ ${item.name} chưa thu`);
};

// ── DEBT TYPE SHEET ───────────────────────────────────────────

// Changing a selector explicitly suggests a fresh name. Merely opening
// a legacy card, editing its note or recording a payment does not rename it.
let refreshBankChoice=()=>{};
function setupCardBank(card){
  const el=id=>document.getElementById('md-'+id);
  const select=el('bank-code'),name=el('name'),mode=el('tracking');
  if(!select.options.length){
    select.add(new Option('Khác','OTHER'));
    for(const [code,label] of Object.entries(cardBanks))select.add(new Option(label,code));
  }
  const bank=card?identity(card):'OTHER';
  select.value=isBankCode(bank)?bank:'OTHER';
  select.dataset.chosen='';
  const locked=!!card?.installment;
  mode.value=validRollover(card?.rollover)?'rollover':'regular';
  mode.disabled=locked;mode.hidden=locked;
  el('plan-status').hidden=!locked;
  el('card-details').open=!card;
  el('name-toggle').setAttribute('aria-expanded','false');
  const info=locked?null:card?.rollover;
  setInputFmt('md-roll-amount',info?.amount||0);
  setInputFmt('md-roll-fee',info?.fee||0);
  el('roll-partial').checked=!!info&&info.amount!==card.used;
  el('roll-override').checked=!locked&&card?.type==='td'&&
    (info?card.monthly!==info.fee:card.monthly>0);
  if(info?.fee===0)el('roll-fee').value='0';
  const preview=()=>{
    el('bank-preview').innerHTML=bankMark({type:el('type').value,bankCode:select.value});
    el('bank-value').textContent=cardBanks[select.value]||'Khác';
  };
  refreshBankChoice=preview;
  const picker=document.getElementById('bank-picker'),trigger=el('bank-open'),list=document.getElementById('bank-picker-list');
  const pickerClose=document.getElementById('bank-picker-close');
  trigger.onclick=()=>{
    if(picker.open)return;
    list.replaceChildren();
    const choices=[...Object.entries(cardBanks),['OTHER','Khác']];
    for(const [code,label] of choices){
      const row=document.createElement('button'),text=document.createElement('span'),indicator=document.createElement('span');
      const logo=document.createElement('span');logo.className='bp-mark';logo.setAttribute('aria-hidden','true');
      logo.innerHTML=bankMark({type:el('type').value,bankCode:code});
      row.type='button';row.className='bp-option';row.dataset.bank=code;
      row.setAttribute('aria-pressed',String(select.value===code));
      text.textContent=label;indicator.className='bp-check';indicator.textContent=select.value===code?'✓':'';
      indicator.setAttribute('aria-hidden','true');row.append(logo,text,indicator);
      row.onclick=()=>{
        if(select.value!==code){
          select.value=code;select.dispatchEvent(new Event('change',{bubbles:true}));
        }
        picker.close();
      };
      list.append(row);
    }
    picker.showModal();trigger.setAttribute('aria-expanded','true');
    const selected=list.querySelector('[aria-pressed="true"]');
    if(select.value==='OTHER'){list.scrollTop=0;pickerClose.focus({preventScroll:true});}
    else {selected?.focus({preventScroll:true});selected?.scrollIntoView({block:'nearest'});}
  };
  pickerClose.onclick=()=>picker.close();
  picker.onclose=()=>{
    trigger.setAttribute('aria-expanded','false');
    if(document.getElementById('modal-debt').classList.contains('open'))trigger.focus({preventScroll:true});
  };
  picker.onclick=e=>{if(e.target===picker)picker.close();};
  list.onkeydown=e=>{
    if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
    const rows=[...list.querySelectorAll('button')],i=rows.indexOf(document.activeElement);
    const next=e.key==='Home'?0:e.key==='End'?rows.length-1:i+(e.key==='ArrowDown'?1:-1);
    e.preventDefault();rows[Math.max(0,Math.min(rows.length-1,next))]?.focus();
  };
  const suggest=()=>{
    name.value=automaticCardName(select.value,locked?'installment':mode.value);
    name.dataset.naming='auto';
    syncName();
  };
  const syncName=()=>{el('name-preview').textContent=name.value||'Thẻ tín dụng';};
  name.dataset.naming='unchanged';
  if(!card&&el('type').value==='td')suggest();
  if(locked&&card.autoCardName)name.value=cardDisplayName(card);
  name.oninput=()=>{name.dataset.naming='manual';syncName();};
  el('name-toggle').onclick=()=>{
    const opening=el('name-field').hidden;
    el('name-field').hidden=!opening;
    el('name-toggle').setAttribute('aria-expanded',String(opening));
    if(opening)name.focus();
  };
  select.onchange=()=>{
    select.dataset.chosen='1';
    if(el('type').value==='td')suggest();
    else if(!name.value.trim()||name.dataset.naming==='auto'){
      name.value=cardBanks[select.value]?cardBanks[select.value]+' · Khoản vay':'Khoản vay';
      name.dataset.naming='auto';syncName();
    }
    preview();
  };
  mode.onchange=()=>{suggest();updateCardEditor();};
  syncName();
  preview();
}
function cardEditorAmounts(){
  const el=id=>document.getElementById('md-'+id);
  const used=getInputVal('md-used'),limit=getInputVal('md-limit');
  const fee=getInputVal('md-roll-fee');
  const enabled=!el('tracking').disabled&&el('tracking').value==='rollover';
  const override=el('roll-override').checked,partial=el('roll-partial').checked;
  const amount=partial?getInputVal('md-roll-amount'):used;
  const monthly=enabled&&!override?fee:getInputVal('md-monthly-td');
  return {used,limit,fee,enabled,override,partial,amount,monthly};
}
function updateCardEditor(){
  const el=id=>document.getElementById('md-'+id);
  const {used,limit,fee,enabled,override,partial,amount,monthly}=cardEditorAmounts();
  const known=Number.isSafeInteger(limit)&&limit>0&&Number.isSafeInteger(used)&&used>=0;
  const over=known&&used>limit;
  el('available').textContent=known?fmt(Math.max(0,limit-used)):'—';
  el('available-note').textContent=over?'Vượt hạn mức '+fmt(used-limit):known?'Ước tính theo Ví':'Chưa có hạn mức hợp lệ';
  el('rollover').hidden=!enabled;
  el('monthly-field').hidden=enabled&&!override;
  el('payment-caption').hidden=enabled||el('tracking').disabled;
  el('monthly-label').textContent=enabled?'Số tiền theo lịch/tháng (đ)':'Số tiền cần trả / tháng (đ)';
  el('roll-summary').hidden=!enabled;
  if(!enabled)return;
  el('roll-amount-field').hidden=!partial;
  const ready=!!el('roll-fee').value.trim()&&validRollover({amount,fee});
  const tooHigh=Number.isSafeInteger(used)&&amount>used;
  el('roll-rate').textContent=ready&&!tooHigh?feeRate({amount,fee}):'—';
  const day=Number(el('payday').value);
  el('roll-summary-label').textContent='Theo lịch'+(Number.isInteger(day)&&day>=1&&day<=31?' · ngày '+day:'')+' mỗi tháng';
  const monthlyKnown=Number.isSafeInteger(monthly)&&monthly>=0&&
    (override?!!el('monthly-td').value.trim():ready&&!tooHigh);
  el('roll-summary-value').textContent=monthlyKnown?fmt(monthly):'—';
  const note=el('roll-hint');
  note.textContent=tooHigh?'Số tiền đáo hạn không được vượt dư nợ thẻ.':
    ready&&override&&monthly>=0&&fee!==monthly?'Lịch giữ '+fmt(monthly)+'/tháng; không cộng thêm phí '+fmt(fee)+'.':'';
  note.hidden=!note.textContent;
}

function showDebtSheet(){
  const modal=document.getElementById('modal-debt');
  modal.classList.add('open');
  document.getElementById('md-scroll').scrollTop=0;
}
function toggleTcFields(type){
  const card=type==='td';
  document.getElementById('md-bank-field').hidden=false;
  document.getElementById('md-bank-label').textContent=card?'Ngân hàng phát hành':'Ngân hàng / bên cho vay';
  document.querySelector('#md-name-toggle').hidden=!card;
  document.querySelector('.md-name-line').hidden=!card;
  refreshBankChoice();
  document.getElementById('md-card-overview').hidden=!card;
  document.getElementById('md-limit-field').hidden=!card;
  document.getElementById('md-name-field').hidden=card&&document.getElementById('md-name-toggle').getAttribute('aria-expanded')!=='true';
  document.querySelector('#md-card-details > summary').textContent='Thông tin và tùy chọn';
  document.getElementById('modal-debt').oninput=()=>{updateCardEditor();syncDebtSave();};
  document.getElementById('modal-debt').onchange=syncDebtSave;
  for(const id of ['md-roll-override','md-roll-partial'])document.getElementById(id).onchange=updateCardEditor;
  updateCardEditor();
  document.getElementById('md-name-label').textContent=card?'Tên thẻ hiển thị':'Tên ngân hàng / tổ chức';
  document.getElementById('md-name').placeholder=card?'Ví dụ: Thẻ chi tiêu':'Ví dụ: TP Bank';
  document.getElementById('md-td-fields').style.display=type==='td'?'block':'none';
  document.getElementById('md-tc-fields').style.display=type==='tc'?'block':'none';
}
window.onDebtTypeChange=val=>toggleTcFields(val);

window.calcTcFields=function(){
  const P    =getInputVal('md-principal');
  const rate =Number(document.getElementById('md-rate')?.value)||0;
  const total=Number(document.getElementById('md-totalterm')?.value)||0;
  const paid =Number(document.getElementById('md-curterm')?.value)||0;
  const preview=document.getElementById('tc-calc-preview');
  if(!Number.isFinite(P)||P<=0||rate<0||!Number.isInteger(total)||total<1||total>600||!Number.isInteger(paid)||paid<0||paid>total){if(preview)preview.style.display='none';return;}

  // FIX 1: dùng method từ form, dùng tcCurrentPayment thay vì tcCalc (không tồn tại)
  const method=document.getElementById('md-method')?.value||'reducing_balance';
  const {monthly}=tcCurrentPayment({principal:P,rate,totalTerm:total,curTerm:paid,method});
  // FIX 2: truyền đủ 5 tham số cho tcBalance (thêm method)
  const remain=tcBalance(P,rate,total,method,paid);
  // Lãi tháng tới dùng tcCurrentPayment luôn (chính xác hơn công thức thủ công)
  const nextTerm=tcCurrentPayment({principal:P,rate,totalTerm:total,curTerm:paid,method});
  const interest=nextTerm.interest;
  const prinPart=nextTerm.principal;
  // FIX 6: tổng lãi còn lại — tính bằng cách cộng interest từng kỳ còn lại
  const remainingInterest=Array.from({length:total-paid},(_,i)=>
    tcPaymentAtTerm(P,rate,total,method,paid+1+i).interest
  ).reduce((a,b)=>a+b,0);

  if(preview){
    preview.style.display='block';
    document.getElementById('tc-calc-monthly').textContent=fmt(monthly);
    document.getElementById('tc-calc-remain').textContent =fmt(remain);
    document.getElementById('tc-calc-interest').textContent=fmt(interest);
    document.getElementById('tc-calc-principal').textContent=fmt(prinPart);
    document.getElementById('tc-calc-total-int').textContent=fmt(remainingInterest);
    document.getElementById('tc-calc-total-pay').textContent=fmt(Array.from({length:Math.max(0,total-paid)},(_,i)=>tcPaymentAtTerm(P,rate,total,method,paid+1+i).total).reduce((s,v)=>s+v,0));
  }
};
window.calcTdFields=function(){
  const used=getInputVal('md-used');
  const rateMonth=Number(document.getElementById('md-td-rate')?.value)||0;
  if(used&&rateMonth){
    // Phí tối thiểu = lãi tháng này (used × rate/100) làm tròn lên 50k
    const interest=Math.round(used*rateMonth/100);
    const minFee=Math.max(50000,Math.ceil(interest/50000)*50000);
    setInputFmt('md-monthly-td',minFee);
  }
};
window.calcCurTermFromDate=function(){
  const dateVal=document.getElementById('md-disburse-date')?.value;
  if(!dateVal) return;
  const start=new Date(dateVal+'T12:00:00');
  const now=new Date();
  const months=(now.getFullYear()-start.getFullYear())*12+(now.getMonth()-start.getMonth());
  const day=Number(document.getElementById('md-payday')?.value)||1;
  const loan={type:'tc',payDay:day,disburseDate:dateVal};
  // Suggest only prior calendar instalments. This month's due date is handled by the schedule.
  const curTerm=Math.max(0,months-(isPaymentMonth(loan,dateVal.slice(0,7))?0:1));
  const el=document.getElementById('md-curterm');
  if(el) el.value=curTerm;
  calcTcFields();
};
// A saved card is the only source of principal. Never convert an unsaved draft.
let debtEditorInitial=[];
function debtEditorValues(){
  return [...document.querySelectorAll('#md-scroll input,#md-scroll select')]
    .map(x=>x.type==='checkbox'?x.checked:x.value);
}
function syncDebtSave(){
  const save=document.getElementById('md-save'),type=document.getElementById('md-type');
  const holder=document.getElementById('md-card-plan');
  const entry=holder.querySelector('button');
  const canOpenPlan=type.value==='td'&&!!entry;
  const dirty=!equal(debtEditorInitial,debtEditorValues());
  if(entry&&!entry.disabled)entry.textContent=dirty?entry.dataset.dirtyLabel:entry.dataset.cleanLabel;
  holder.hidden=!canOpenPlan;
  const slot=document.getElementById(canOpenPlan?'md-head-action':'md-foot-action');
  if(save.parentElement!==slot)slot.append(save);
  save.hidden=canOpenPlan&&!dirty;
  document.getElementById('md-foot-action').hidden=canOpenPlan;
}
function preparePlanEditor(card){
  const holder=document.getElementById('md-card-plan'),hint=document.getElementById('md-card-plan-hint');
  holder.replaceChildren();
  const locked=!!card?.installment;
  for(const id of ['md-used','md-monthly-td','md-payday'])document.getElementById(id).readOnly=locked;
  document.getElementById('md-type').disabled=locked;
  hint.hidden=!locked;
  if(locked){
    const {managed,marks}=projectCardPlans([card],ticks,currentMonth);
    const view=managed[0];
    document.getElementById('md-monthly-td').value=fmtNoUnit(paymentAmount(view,marks[card.id]));
    document.getElementById('md-used').value=fmtNoUnit(view.used);
    updateCardEditor();
    hint.textContent='Gốc còn lại theo lịch, không phải số dư sao kê. Ngày và số tiền đã khóa theo lịch trả góp.';
    if(card.installment.outsidePrincipal>0){
      hint.textContent='Tổng dư nợ gồm '+fmt(card.installment.outsidePrincipal)+' ngoài trả góp, chưa có lịch trả riêng. Ngày và số tiền đã khóa theo lịch.';
    }
  }
  debtEditorInitial=debtEditorValues();
  if(card?.type==='td'&&(locked||card.used&&!card.settled&&currentMonth===localDate().slice(0,7)&&isDebtActive(card,currentMonth))){
    attachPlanEntry(holder,card,()=>{
      try{guardEdit('debt',card.id);}
      catch(e){showToast(e.message);return null;}
      return planSession(card.id,true);
    });
    const entry=holder.querySelector('button'),openPlan=entry.onclick;
    entry.dataset.cleanLabel=entry.textContent;
    entry.dataset.dirtyLabel=locked?'Lưu thẻ và xem lịch':'Lưu thẻ và mở trả góp';
    entry.onclick=async()=>{
      if(entry.disabled)return;
      if(equal(debtEditorInitial,debtEditorValues())){openPlan();return;}
      const scroll=document.getElementById('md-scroll'),save=document.getElementById('md-save');
      const modal=document.getElementById('modal-debt'),owner=uid;
      entry.disabled=true;entry.textContent='Đang lưu thẻ…';
      scroll.inert=true;save.disabled=true;
      let saved;
      try{saved=await window.saveDebt({keepOpen:true});}
      finally{
        scroll.inert=false;save.disabled=false;entry.disabled=false;
        if(entry.isConnected)syncDebtSave();
      }
      if(!saved||uid!==owner||!modal.classList.contains('open')||!holder.contains(entry))return;
      window.openDebtEdit(card.id);
      const ready=holder.querySelector('button');
      if(ready)ready.click();
      else showToast('Đã lưu thẻ. Thẻ không còn dư nợ để chuyển trả góp.');
    };
  }
  syncDebtSave();
}
window.openDebtModal=function(type){
  editDebtId=null;
  document.getElementById('md-title').textContent=type==='td'?'Thêm thẻ tín dụng':'Thêm khoản vay';
  ['md-name','md-payday','md-limit','md-used','md-monthly-td','md-settle-fee','md-note-td',
   'md-principal','md-rate','md-totalterm','md-curterm','md-note-tc','md-td-rate'].forEach(id=>{
    const e=document.getElementById(id);if(e){if(e.hasAttribute('aria-invalid'))setInputFmt(id,0);else e.value='';}
  });
  const dd=document.getElementById('md-disburse-date');if(dd) dd.value='';
  document.getElementById('md-type').value=type;
  document.getElementById('md-del').hidden=true;
  const prev=document.getElementById('tc-calc-preview');if(prev) prev.style.display='none';
  const mh=document.getElementById('method-help');if(mh) mh.style.display='none';
  setupCardBank();
  toggleTcFields(type);
  preparePlanEditor(null);
  showDebtSheet();
};
window.openDebtEdit=function(id){
  const d=debts.find(x=>x.id===id);if(!d)return;
  captureEdit('debt',s=>s.debts.find(d=>d.id===id));
  editDebtId=id;
  document.getElementById('md-title').textContent=d.type==='td'?'Chỉnh sửa thẻ':'Chỉnh sửa khoản vay';
  document.getElementById('md-name').value=d.name;
  document.getElementById('md-type').value=d.type;
  setupCardBank(d);
  document.getElementById('md-payday').value=d.payDay||'';
  document.getElementById('md-del').hidden=false;
  document.getElementById('md-del').textContent=isDebtActive(d,currentMonth)?'Ngừng theo dõi':'Theo dõi lại';
  if(d.type==='td'){
    setInputFmt('md-limit',d.limit||0);
    setInputFmt('md-used',d.used||0);
    setInputFmt('md-monthly-td',d.monthly||0);
    if(d.monthly===0&&d.rollover)document.getElementById('md-monthly-td').value='0';
    setInputFmt('md-settle-fee',d.settleFee||0);
    document.getElementById('md-note-td').value=d.note||'';
  } else {
    setInputFmt('md-principal',d.principal||0);
    document.getElementById('md-disburse-date').value=d.disburseDate||'';
    document.getElementById('md-rate').value=d.rate||'';
    document.getElementById('md-totalterm').value=d.totalTerm||'';
    document.getElementById('md-curterm').value=d.curTerm||'';
    document.getElementById('md-note-tc').value=d.note||'';
    // Tooltip giải thích phương pháp tính lãi nếu có element
    const methodEl=document.getElementById('md-method');
    if(methodEl) methodEl.value=d.method||'reducing_balance';
    setTimeout(window.calcTcFields,100);
  }
  toggleTcFields(d.type);
  preparePlanEditor(d);
  showDebtSheet();
};
window.saveDebt=async function({keepOpen=false}={}){
  const verify=guardEdit('debt',editDebtId);
  const original=debts.find(d=>d.id===editDebtId);
  const locked=original?.installment;
  const name   =document.getElementById('md-name').value.trim();
  const type   =document.getElementById('md-type').value;
  if(locked&&type!=='td'){showToast('Thẻ đang có lịch trả góp.');return;}
  const payDay =Number(document.getElementById('md-payday').value)||0;
  if(!name){
    if(document.getElementById('md-name-field').hidden)document.getElementById('md-name-toggle').click();
    document.getElementById('md-name').focus();showToast('Nhập tên.');return;
  }
  if(!Number.isInteger(payDay)||payDay<1||payDay>31){showToast('Ngày thanh toán từ 1 đến 31.');return;}
  const bankCode=document.getElementById('md-bank-code').value;
  if(!isBankCode(bankCode)){showToast('Chọn ngân hàng có trong danh sách hoặc Khác.');return;}
  let obj={name,type,payDay};
  if(type==='td'||bankCode!=='OTHER'||Object.hasOwn(original||{},'bankCode')||document.getElementById('md-bank-code').dataset.chosen) obj.bankCode=bankCode;
  if(type==='td'){
    const {limit,used,monthly,amount,fee,enabled,partial,override}=cardEditorAmounts();
    const settleFee=getInputVal('md-settle-fee');
    const note     =document.getElementById('md-note-td').value.trim();
    if(![limit,used,monthly,settleFee].every(n=>Number.isSafeInteger(n)&&n>=0)){
      showToast('Kiểm tra lại các số tiền của thẻ.');return;
    }
    if(!locked&&!enabled&&!monthly){showToast('Nhập số tiền cần trả mỗi tháng.');return;}
    if(enabled&&override&&!document.getElementById('md-monthly-td').value.trim()){
      showToast('Nhập số tiền theo lịch. Nếu không cần trả, nhập 0.');return;
    }
    const mode=document.getElementById('md-tracking').value;
    if(!locked&&mode!=='regular'&&mode!=='rollover'){showToast('Chọn hình thức theo dõi.');return;}
    obj={...obj,limit,used,monthly,settleFee,note};
    if(!locked&&mode==='rollover'){
      if(!Number.isSafeInteger(amount)||amount<=0||amount>used){
        showToast('Số tiền đáo hạn phải lớn hơn 0 và không vượt dư nợ thẻ.');
        document.getElementById(partial?'md-roll-amount':'md-used').focus();return;
      }
      if(!document.getElementById('md-roll-fee').value.trim()||!validRollover({amount,fee})){
        showToast('Nhập phí dịch vụ mỗi tháng. Nếu miễn phí, nhập 0.');
        document.getElementById('md-roll-fee').focus();return;
      }
      obj.rollover={amount,fee};
    }
    const naming=document.getElementById('md-name').dataset.naming;
    if(naming==='auto'){
      // Retain the pre-plan mode in storage; installment naming is view-only.
      obj.name=automaticCardName(bankCode,mode);
      obj.autoCardName=true;
    }else if(naming==='unchanged'&&original?.type==='td'){
      obj.name=original.name;
    }else if(original?.autoCardName)obj.autoCardName=false;
  } else {
    const principal =getInputVal('md-principal');
    const rate      =Number(document.getElementById('md-rate').value)||0;
    const totalTerm =Number(document.getElementById('md-totalterm').value)||0;
    const curTerm   =Number(document.getElementById('md-curterm').value)||0;
    const disburseDate=document.getElementById('md-disburse-date').value||'';
    const note      =document.getElementById('md-note-tc').value.trim();
    const method    =document.getElementById('md-method')?.value||'reducing_balance';
    if(!Number.isSafeInteger(principal)||principal<=0||!Number.isFinite(rate)||rate<0||!Number.isInteger(totalTerm)||totalTerm<1||totalTerm>600||!Number.isInteger(curTerm)||curTerm<0||curTerm>totalTerm){showToast('⚠️ Nhập đủ vốn gốc, lãi suất, số kỳ');return;}
    const settled=curTerm>=totalTerm&&totalTerm>0;
    obj={...obj,principal,rate,totalTerm,curTerm,disburseDate,note,method,settled,rateConverted:true};
  }
  if(editDebtId){
    const d=debts.find(x=>x.id===editDebtId);
    if(d){
      if(locked)Object.assign(obj,{type:d.type,payDay:d.payDay,monthly:d.monthly,used:d.used});
      if(d.type==='td'&&obj.type!=='td')delete d.autoCardName;
      if(!locked&&!obj.rollover)delete d.rollover;
      Object.assign(d,obj);
    }
  }
  else debts.push({id:'d'+Date.now(),startMonth:currentMonth,...obj});
  await saveToFirestore({verify});
  if(!keepOpen)window.closeModal('modal-debt');
  renderAll();
  if(!keepOpen)showToast(editDebtId?'✓ Đã cập nhật':'✓ Đã thêm');
  return true;
};
window.deleteDebt=function(){
  const d=debts.find(x=>x.id===editDebtId);if(!d)return;
  const active=isDebtActive(d,currentMonth);
  confirmAction(active?'Ngừng theo dõi từ tháng đang chọn? Thông tin và lịch sử thanh toán vẫn được giữ.':'Theo dõi lại từ tháng đang chọn?',async()=>{
    const verify=guardEdit('debt',editDebtId);
    const current=debts.find(item=>item.id===editDebtId);
    current.activity={...current.activity,[currentMonth]:!active};
    await saveToFirestore({verify});window.closeModal('modal-debt');renderAll();showToast(active?'Đã ngừng theo dõi':'Đã theo dõi lại');
  });
};

// ── FINANCE MODAL ─────────────────────────────────────────────
function setupFinOptions(item){
  const state={income,expense,recurringPlans,monthlyPlans};
  document.getElementById('mf-start').value=currentMonth;
  document.getElementById('mf-day').value=item?.payDay||1;
  document.getElementById('mf-repeat').value=!item||isRecurringPlan(state,finMode,item,currentMonth)?'recurring':'month';
  fillSelect('mf-debt',debts.filter(d=>!d.settled||ticks[currentMonth]?.[d.id]).map(d=>({id:d.id,name:cardDisplayName(d)})),'Không liên kết khoản nợ',item?.debtId||'');
  document.getElementById('mf-debt-field').hidden=finMode!=='expense';
  document.getElementById('mf-amount').readOnly=!!item?.debtId&&debts.some(d=>d.id===item.debtId);
}

window.syncFinDebt=function(){
 const d=getState().managedDebts.find(x=>x.id===document.getElementById('mf-debt').value);
 document.getElementById('mf-amount').readOnly=!!d;
 if(d)setInputFmt('mf-amount',paymentAmount(d,ticks[currentMonth]?.[d.id]));
};
window.openFinModal=function(mode){
  finMode=mode;editFinId=null;setupFinOptions();
  document.getElementById('mf-title').textContent=mode==='income'?'Thêm khoản dự thu':'Thêm khoản dự chi';
  document.getElementById('mf-name').value='';
  setInputFmt('mf-amount',0);
  document.getElementById('mf-note').value='';
  document.getElementById('mf-del').style.display='none';
  document.getElementById('modal-fin').classList.add('open');

};
window.openFinEdit=function(mode,id){
  finMode=mode;
  const list=getState()[mode];
  const it=list.find(x=>x.id===id);if(!it)return;
  captureEdit('fin',s=>plansForMonth(s,currentMonth)[mode].find(p=>p.id===id));
  editFinId=id;setupFinOptions(it);
  document.getElementById('mf-title').textContent=mode==='income'?'Sửa khoản dự thu':'Sửa khoản dự chi';
  document.getElementById('mf-name').value=it.name;
  setInputFmt('mf-amount',it.amount);
  window.syncFinDebt();
  document.getElementById('mf-note').value=it.note||'';
  document.getElementById('mf-del').style.display='block';
  document.getElementById('modal-fin').classList.add('open');
};
window.saveFin=async function(){
  const verify=guardEdit('fin',editFinId);
  const name=document.getElementById('mf-name').value.trim(),amount=getInputVal('mf-amount'),note=document.getElementById('mf-note').value.trim();
  const scope=document.getElementById('mf-repeat').value,debtId=finMode==='expense'?document.getElementById('mf-debt').value:'';
  if(!name||!Number.isFinite(amount)||amount<=0){showToast('Nhập tên và số tiền hợp lệ.');return;}
  const startMonth=document.getElementById('mf-start').value;
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(startMonth)){showToast('Chọn tháng bắt đầu hợp lệ.');return;}
  const payDay=Number(document.getElementById('mf-day').value);
  if(!Number.isInteger(payDay)||payDay<1||payDay>31){showToast('Chọn ngày từ 1 đến 31.');return;}
  const item={id:editFinId||'f-'+crypto.randomUUID(),name,amount,note,debtId,startMonth,payDay};
  const old=getState()[finMode].find(p=>p.id===editFinId);
  if(debtId&&debtId!==old?.debtId&&(txns[startMonth]||[]).some(t=>t.planId===item.id)){
    showToast('Khoản này đã có giao dịch. Hãy gỡ liên kết kế hoạch trong giao dịch trước khi liên kết nợ.');return;
  }
  ({monthlyPlans,recurringPlans}=changePlan({income,expense,monthlyPlans,recurringPlans},startMonth,finMode,item,scope));
  await saveToFirestore({verify});currentMonth=startMonth;syncMonthForPicker();window.closeModal('modal-fin');renderAll();showToast(scope==='recurring'?'Đã lưu khoản cố định hằng tháng':'Đã lưu cho tháng đang chọn');
};
window.deleteFin=function(){
  if(!editFinId)return;
  const scope=document.getElementById('mf-repeat').value;
  confirmAction(scope==='recurring'?'Dừng khoản cố định từ tháng đang chọn? Các tháng trước vẫn được giữ.':'Xóa khoản này khỏi tháng đang chọn?',async()=>{
    const verify=guardEdit('fin',editFinId);
    ({monthlyPlans,recurringPlans}=changePlan({income,expense,monthlyPlans,recurringPlans},document.getElementById('mf-start').value||currentMonth,finMode,{id:editFinId},scope,true));
    await saveToFirestore({verify});window.closeModal('modal-fin');renderAll();showToast('Đã cập nhật');
  });
};

// ── TOOLS ─────────────────────────────────────────────────────
window.toggleTool=function(id){
  const body=document.getElementById('body-'+id);const arrow=document.getElementById('arr-'+id);if(!body)return;
  const isOpen=body.classList.contains('open');
  document.querySelectorAll('.tool-body').forEach(b=>b.classList.remove('open'));
  document.querySelectorAll('.tool-arrow').forEach(a=>a.classList.remove('open'));
  if(!isOpen){body.classList.add('open');arrow.classList.add('open');}
};
window.calcInterest=function(){
  const P       =getInputVal('ti-principal');
  const rYear   =Number(document.getElementById('ti-rate').value)||0;
  const n       =Number(document.getElementById('ti-terms').value)||0;
  const method  =document.getElementById('ti-method')?.value||'reducing_balance';
  const res     =document.getElementById('ti-result');
  if(!Number.isFinite(P)||P<=0||rYear<0||!Number.isInteger(n)||n<1||n>600){showToast('Kiểm tra số tiền, lãi suất và thời hạn.');return;}
  const r=rYear/100/12;
  let monthly,total,interest;
  if(method==='fixed_principal'){
    const princ=P/n;
    const firstMonth=princ+P*r;
    const lastMonth =princ+(P/n)*r;
    total   =tcTotalInterest(P,rYear,n,'fixed_principal')+P;
    interest=tcTotalInterest(P,rYear,n,'fixed_principal');
    monthly =firstMonth; // tháng đầu (cao nhất)
    res.className='tool-result show';
    res.innerHTML=`<div class="tr-row"><span class="tr-label">Trả tháng đầu</span><span class="tr-val" style="color:var(--accent)">${fmt(firstMonth)}</span></div>
      <div class="tr-row"><span class="tr-label">Trả tháng cuối</span><span class="tr-val" style="color:var(--accent)">${fmt(lastMonth)}</span></div>
      <div class="tr-row"><span class="tr-label">Tổng trả ${n} kỳ</span><span class="tr-val">${fmt(total)}</span></div>
      <div class="tr-row"><span class="tr-label">Tổng tiền lãi</span><span class="tr-val" style="color:var(--red)">${fmt(interest)}</span></div>
      <div class="tr-row"><span class="tr-label">Vốn gốc</span><span class="tr-val">${fmt(P)}</span></div>`;
  } else {
    const pmt=r?P*r*Math.pow(1+r,n)/(Math.pow(1+r,n)-1):P/n;
    total=pmt*n; interest=total-P;
    res.className='tool-result show';
    res.innerHTML=`<div class="tr-row"><span class="tr-label">Trả mỗi tháng (cố định)</span><span class="tr-val" style="color:var(--accent)">${fmt(pmt)}</span></div>
      <div class="tr-row"><span class="tr-label">Tổng trả ${n} kỳ</span><span class="tr-val">${fmt(total)}</span></div>
      <div class="tr-row"><span class="tr-label">Tổng tiền lãi</span><span class="tr-val" style="color:var(--red)">${fmt(interest)}</span></div>
      <div class="tr-row"><span class="tr-label">Vốn gốc</span><span class="tr-val">${fmt(P)}</span></div>`;
  }
};
window.calcSaving=function(){
  const goal=getInputVal('sc-goal');const rYear=Number(document.getElementById('sc-rate').value)/100||0;
  const months=Number(document.getElementById('sc-months').value)||0;
  const res=document.getElementById('sc-result');
  if(!Number.isFinite(goal)||goal<=0||rYear<0||!Number.isInteger(months)||months<1||months>1200){showToast('Kiểm tra số tiền, lãi suất và thời hạn.');return;}
  const r=rYear/12;
  const monthly=r>0?goal*r/(Math.pow(1+r,months)-1):goal/months;
  const totalDeposit=monthly*months;
  // FIX UX: lãi kép tích lũy = goal - tổng gốc đã gửi (không âm khi r=0)
  const interest=Math.max(0,goal-totalDeposit);
  res.className='tool-result show';
  res.innerHTML=`<div class="tr-row"><span class="tr-label">Cần gửi mỗi tháng</span><span class="tr-val" style="color:var(--green)">${fmt(monthly)}</span></div>
    <div class="tr-row"><span class="tr-label">Tổng tiền gốc</span><span class="tr-val">${fmt(totalDeposit)}</span></div>
    <div class="tr-row"><span class="tr-label">Lãi kép tích lũy</span><span class="tr-val" style="color:var(--accent)">${fmt(interest)}</span></div>
    <div class="tr-row"><span class="tr-label">Mục tiêu</span><span class="tr-val" style="color:var(--green)">${fmt(goal)}</span></div>`;
};

// ── SETTINGS ──────────────────────────────────────────────────
window.toggleAcc=function(id){
  const body=document.getElementById('body-'+id);const arrow=document.getElementById('arr-'+id);if(!body)return;
  const isOpen=body.classList.contains('open');
  body.classList.toggle('open',!isOpen);
  body.hidden=isOpen;
  arrow?.classList.toggle('open',!isOpen);
  document.querySelector(`[aria-controls="body-${id}"]`)?.setAttribute('aria-expanded',String(!isOpen));
};
window.toggleSettMenu=function(){
  const menu=document.getElementById('sett-menu');
  const overlay=document.getElementById('sett-dd-overlay');
  const btn=document.getElementById('sett-more-btn');
  if(!menu) return;
  const isOpen=menu.classList.contains('open');
  menu.classList.toggle('open',!isOpen);
  if(overlay) overlay.classList.toggle('open',!isOpen);
  if(btn) btn.classList.toggle('active',!isOpen);
};
window.openThemeSheet=function(){
  const menu=document.getElementById('sett-menu');
  const overlay=document.getElementById('sett-dd-overlay');
  const btn=document.getElementById('sett-more-btn');
  if(menu) menu.classList.remove('open');
  if(overlay) overlay.classList.remove('open');
  if(btn) btn.classList.remove('active');
  document.getElementById('modal-theme')?.classList.add('open');
};

// Export and restore use an explicit user download, never localStorage.
function downloadJSON(data,name){
  const blob=new Blob([writeBackup(data)],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=name;
  a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
window.exportJSON=function(){
  if(!loaded||isSavingToFirestore){showToast('Chờ đồng bộ xong rồi tải bản sao.');return;}
  downloadJSON(persisted(),'vi-cua-toi-'+currentMonth+'.json');
  showToast('Đã yêu cầu tải bản sao.');
};

window.previewRestore=async function(input){
  const file=input.files[0];input.value='';
  if(!file)return;
  if(!loaded||!uid)throw new Error('Chờ dữ liệu tải xong trước khi khôi phục.');
  if(file.size>MAX_FILE_BYTES)throw new Error('Tệp quá lớn. Chọn bản sao JSON tối đa 4 MB.');
  const owner=uid,today=localDate(),before=clone(baseline);
  const verify=state=>{
    if(uid!==owner||!loaded||today!==localDate()||!equal(before,state))
      throw new Error('Ví đã thay đổi. Vui lòng chọn lại tệp để xem số liệu mới.');
  };
  const restore=readBackup(await file.text(),today);
  const describe=s=>fmt(balanceSummary(s.balanceNotes,s.walletBase,s.txns,today).total)+
    ', '+Object.values(s.txns).flat().length+' giao dịch, '+s.debts.length+' khoản nợ, '+(s.assets?.length||0)+' tài sản khác';
  verify(persisted());
  if(equal(before,restore)){showToast('Bản sao trùng với ví hiện tại. Không cần khôi phục.');return;}
  const preview='Ví hiện tại: '+describe(before)+'. Sau khôi phục: '+describe(restore)+'. '+
    (restore.automation.enabled?'Đã tính cả các kỳ tự động đến hôm nay. ':'')+
    'Xác nhận để tải bản dự phòng của ví hiện tại. Chưa thay đổi dữ liệu.';
  confirmAction(preview,()=>{
    verify(persisted());
    const filename='vi-truoc-khoi-phuc-'+today+'-'+Date.now()+'.json';
    downloadJSON(before,filename);
    confirmAction('Chỉ xác nhận sau khi đã lưu tệp '+filename+'. Thay toàn bộ ví hiện tại bằng bản vừa xem trên mọi thiết bị?',async()=>{
      verify(persisted());
      await saveToFirestore({verify,replace:restore});
      edits.clear();renderAll();showToast('Đã khôi phục ví từ bản sao.');
    });
  });
};

// Reset — thêm bước xác nhận thứ hai (UX fix)
window.resetAll=function(){
  confirmAction(
    'Xóa toàn bộ tài sản, số dư, giao dịch, kế hoạch, khoản nợ và ghi chú? Bạn không thể khôi phục sau khi xóa.',
    ()=>confirmAction(
      'Xác nhận xóa toàn bộ dữ liệu tài chính?',
      async()=>{
        debts=clone(DEF_DEBTS);income=clone(DEF_INCOME);expense=clone(DEF_EXPENSE);
        ticks={};txns={};savings=[];loanBook=[];assets=[];walletBase=0;lastAutoMonth='';balanceNotes=[];monthlyPlans={};recurringPlans={};
        await saveToFirestore();renderAll();showToast('Đã xóa toàn bộ dữ liệu');
      }
    )
  );
};

// ── SHARE TXN REPORT (YC3) ───────────────────────────────────

window.shareTxnReport=function(){
  const s=monthSummary(getState()),entries=s.entries;
  const lines=['SỔ TÀI CHÍNH · '+getML(currentMonth),
    'Thu đã ghi: '+fmt(s.totalIn),'Chi đã ghi: '+fmt(s.totalOut),'Chênh lệch thu–chi: '+fmt(s.net),
    'Dự thu: '+fmt(s.fixedIncome),'Dự chi: '+fmt(s.plannedExpense),'Dự chi đã trả: '+fmt(s.paidPlanned),
    'Nợ đã thanh toán: '+fmt(s.paidDebt),
    'Ghi chú tiết kiệm: '+fmt(s.savingTotal),
    'Tiền hiện có: '+fmt(s.balanceTotal),'Còn phải chi: '+fmt(s.reserved),'Tháng này còn dư: '+fmt(s.monthlyBudget),
    ''];
  entries.slice().sort((a,b)=>(b.date||'').localeCompare(a.date||'')).slice(0,10).forEach(t=>lines.push((t.type==='transfer'?'⇄ ':t.type==='in'?'↑ ':'↓ ')+t.name+': '+fmt(t.amount)+(t.date?' · '+t.date:'')));
  if(entries.length>10)lines.push('... và '+(entries.length-10)+' khoản khác');
  document.getElementById('share-txn-text').value=lines.join('\n');
  document.getElementById('modal-share-txn').classList.add('open');
};
window.copyTxnReport=function(){
  const text=document.getElementById('share-txn-text').value;
  navigator.clipboard.writeText(text).then(()=>showToast('Đã sao chép báo cáo')).catch(()=>showToast('Chưa sao chép được. Bạn có thể chọn và sao chép nội dung báo cáo.'));
};

// ── SHARE APP QR (YC4) ───────────────────────────────────────
window.showShareQR=function(){
  const url=window.location.origin+window.location.pathname;
  document.getElementById('qr-url-label').textContent=url;
  const wrap=document.getElementById('qr-canvas-wrap');
  wrap.innerHTML='';
  // Dùng QRCode.js từ CDN nếu có, fallback sang Google Charts API
  if(typeof QRCode!=='undefined'){
    new QRCode(wrap,{text:url,width:180,height:180,colorDark:'#000',colorLight:'#fff'});
  } else {
    const img=document.createElement('img');
    img.src=`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(url)}`;
    img.style='border-radius:8px;width:180px;height:180px';
    img.alt='QR Code';
    wrap.appendChild(img);
  }
  document.getElementById('modal-share-qr').classList.add('open');
};
window.copyShareLink=function(){
  const url=window.location.origin+window.location.pathname;
  navigator.clipboard.writeText(url).then(()=>{showToast('Đã sao chép liên kết');window.closeModal('modal-share-qr');}).catch(()=>showToast('Chưa sao chép được. Bạn có thể chia sẻ mã QR.'));
};

// ── DEBT BADGE TRÊN NAV ───────────────────────────────────────
function updateDebtNavBadge(){
  const badge=document.getElementById('nav-debt-badge');if(!badge)return;
  const {managed,marks:ms}=projectCardPlans(debts,ticks,currentMonth);
  const unpaid=managed.filter(d=>isPaymentMonth(d,currentMonth)&&!d.settled&&!ms[d.id]);
  const count=unpaid.length;
  if(count>0){
    badge.textContent=count>9?'9+':String(count);
    badge.style.display='flex';
  } else {
    badge.style.display='none';
  }
}

// ── AVATAR GOOGLE ─────────────────────────────────────────────
function setGoogleAvatar(user){
  const img=document.getElementById('sett-avatar-img');
  const txt=document.getElementById('sett-avatar-text');
  if(!img||!txt)return;
  if(user&&user.photoURL){
    img.src=user.photoURL;
    img.style.display='block';
    txt.style.display='none';
  } else if(user&&user.isAnonymous){
    img.style.display='none';txt.style.display='';txt.textContent='🔓';
  } else if(user&&user.displayName){
    img.style.display='none';txt.style.display='';
    txt.textContent=user.displayName.split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase();
  } else {
    img.style.display='none';txt.style.display='';txt.textContent='👤';
  }
}

// ── INIT ──────────────────────────────────────────────────────
initMonth();
syncMonthForPicker();
initTheme();
{
  initAccent();
  const th=localStorage.getItem('vn_theme')||'dark';
  setTheme(th);
}

// ── EXPORT CSV (UX#9) ─────────────────────────────────────────

window.exportCSV=function(){
  const accounts=accountEntries(balanceNotes,walletBase),accountName=id=>accounts.find(a=>a.accountId===id)?.name||'';
  const rows=[['Tháng / phạm vi','Nhóm ghi chép','Tên','Số tiền','Ngày ghi','Ghi chú','Tài khoản','Tài khoản nhận','Mã kế hoạch','Mã khoản nợ']];
  Object.entries(txns).forEach(([month,list])=>(list||[]).forEach(t=>rows.push([getML(month),t.type==='transfer'?'Chuyển tiền':t.type==='in'?'Thu đã ghi':'Chi đã ghi',t.name,t.amount,t.date||'',t.cat||'',accountName(t.accountId),accountName(t.toAccountId),t.planId||'',t.debtId||''])));
  const months=new Set([currentMonth,...Object.keys(monthlyPlans),...Object.keys(recurringPlans),...Object.keys(txns),...Object.keys(ticks)]);
  for(const month of [...months].sort()){
    const plan=plansForMonth({income,expense,monthlyPlans,recurringPlans},month);
    for(const mode of ['income','expense'])for(const x of plan[mode])rows.push([getML(month),mode==='income'?'Dự thu':'Dự chi',x.name,x.amount,'',x.note||'','','',x.id,x.debtId||'']);
  }
  Object.entries(recurringPlans).forEach(([month,plan])=>['income','expense'].forEach(mode=>(plan[mode]||[]).forEach(x=>rows.push(['Cố định từ '+getML(month),mode==='income'?'Thu cố định':'Chi cố định',x.name,x.amount,'',x.note||'','','',x.id,x.debtId||'']))));
  income.forEach(x=>rows.push(['Cố định ban đầu','Dự thu',x.name,x.amount,'',x.note||'']));
  expense.forEach(x=>rows.push(['Cố định ban đầu','Dự chi',x.name,x.amount,'',x.note||'']));
  balanceEntries(balanceNotes,walletBase).forEach(x=>rows.push(['Toàn sổ',x.kind==='bank'?'Ngân hàng':x.kind==='cash'?'Tiền mặt':'Ghi chép tiền',x.name,x.amount,x.date||'',x.note||'']));
  savings.forEach(x=>rows.push(['Tích lũy','Tiết kiệm',x.name,x.amount,x.dateISO||x.date||'','']));
  assets.forEach(x=>rows.push(['Tài sản',assetKinds[x.kind],x.name,x.amount,x.date,'Giá trị ước tính','','','','']));
  const csv=rows.map(row=>row.map(value=>'"'+String(value??'').replace(/"/g,'""')+'"').join(',')).join('\n');
  const url=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download='so-tai-chinh-'+currentMonth+'.csv';link.click();URL.revokeObjectURL(url);
  showToast('Đã xuất dữ liệu CSV');
};
// ── METHOD HELP TOGGLE (UX#6) ────────────────────────────────
window.showMethodHelp=function(){
  const el=document.getElementById('method-help');
  if(el) el.style.display=el.style.display==='none'?'block':'none';
};


window.toggleAutomation=async function(enabled){
 automation={...automation,enabled,fromMonth:automation?.fromMonth||localDate().slice(0,7),skips:automation?.skips||{}};
 await saveToFirestore();renderAll();
};
async function refreshSchedule(){
 if(!uid||!loaded||isSavingToFirestore||!automation?.enabled||automation.lastRun===localDate())return;
 applyData(persisted());await saveToFirestore();renderAll();
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshSchedule().catch(e=>showToast(e.message));});
setInterval(()=>refreshSchedule().catch(e=>showToast(e.message)),60000);

// Shared error boundary for asynchronous UI handlers.
for(const [name,handler] of Object.entries(window)){
  if(typeof handler==='function' && handler.constructor.name==='AsyncFunction'){
    window[name]=async function(...args){
      if(isSavingToFirestore){showToast('Đang lưu…');return;}
      try{return await handler.apply(this,args);}
      catch(error){console.error(error);showToast(error.message||'Chưa lưu được. Vui lòng thử lại.');}
    };
  }
}
