/* ============================================================
   FINTRACK v3 — Supabase Edition
   ============================================================ */

// ======================== SUPABASE INIT ========================
let supabase = null;
let currentUser = null;

function getConfig() {
  return {
    url: localStorage.getItem('sb_url') || '',
    key: localStorage.getItem('sb_key') || '',
  };
}

function initSupabase() {
  const { url, key } = getConfig();
  if (!url || !key) return false;
  try {
    supabase = window.supabase.createClient(url, key);
    return true;
  } catch(e) {
    console.error('Supabase init error', e);
    return false;
  }
}

// ======================== STATE ========================
const STATE = { income: [], expenses: [], credits: [] };

// ======================== LOADING ========================
function showLoading(text) {
  const el = document.getElementById('loadingOverlay');
  if (el) el.classList.remove('hidden');
  const t = el && el.querySelector('.loading-text');
  if (t) t.textContent = text || 'Загрузка...';
}
function hideLoading() {
  const el = document.getElementById('loadingOverlay');
  if (el) el.classList.add('hidden');
}

// ======================== SYNC STATUS ========================
function setSyncStatus(state) {
  const el = document.getElementById('syncStatus');
  if (!el) return;
  if (state === 'online')  { el.textContent = '● В сети';         el.className = 'sync-status'; }
  if (state === 'syncing') { el.textContent = '◌ Синхронизация…'; el.className = 'sync-status syncing'; }
  if (state === 'offline') { el.textContent = '● Не в сети';      el.className = 'sync-status offline'; }
}

// ======================== AUTH UI ========================
function showAuthTab(tab) {
  const loginEl    = document.getElementById('authTab-login');
  const registerEl = document.getElementById('authTab-register');
  const btnLogin   = document.getElementById('btnTabLogin');
  const btnReg     = document.getElementById('btnTabRegister');
  if (!loginEl || !registerEl) return;

  if (tab === 'login') {
    loginEl.style.display    = 'block';
    registerEl.style.display = 'none';
    if (btnLogin)  btnLogin.classList.add('active');
    if (btnReg)    btnReg.classList.remove('active');
  } else {
    loginEl.style.display    = 'none';
    registerEl.style.display = 'block';
    if (btnLogin)  btnLogin.classList.remove('active');
    if (btnReg)    btnReg.classList.add('active');
  }
}

function showConfigPanel() {
  document.getElementById('authConfig').style.display  = 'block';
  document.getElementById('authForms').style.display   = 'none';
  const { url, key } = getConfig();
  if (url) document.getElementById('cfgUrl').value = url;
  if (key) document.getElementById('cfgKey').value = key;
}

function showAuthForms() {
  document.getElementById('authConfig').style.display = 'none';
  document.getElementById('authForms').style.display  = 'block';
  showAuthTab('login');
}

function saveConfig() {
  const url = (document.getElementById('cfgUrl').value || '').trim();
  const key = (document.getElementById('cfgKey').value || '').trim();
  const errEl = document.getElementById('cfgError');
  if (errEl) errEl.textContent = '';

  if (!url || !url.startsWith('https://')) {
    if (errEl) errEl.textContent = 'Введите корректный URL (начинается с https://)';
    return;
  }
  if (!key || key.length < 20) {
    if (errEl) errEl.textContent = 'Введите Anon Key (длинная строка из Settings → API)';
    return;
  }

  localStorage.setItem('sb_url', url);
  localStorage.setItem('sb_key', key);

  if (initSupabase()) {
    showAuthForms();
    setupAuthListeners();
  } else {
    if (errEl) errEl.textContent = 'Не удалось подключиться. Проверьте URL и Key.';
  }
}

// ======================== AUTH ACTIONS ========================
async function signIn() {
  if (!supabase) { showConfigPanel(); return; }
  const email    = (document.getElementById('loginEmail').value    || '').trim();
  const password =  document.getElementById('loginPassword').value || '';
  const errEl    =  document.getElementById('loginError');
  if (errEl) errEl.textContent = '';

  if (!email || !password) { if (errEl) errEl.textContent = 'Заполните email и пароль'; return; }

  showLoading('Вход...');
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  hideLoading();
  if (error) { if (errEl) errEl.textContent = translateAuthError(error.message); }
}

async function signUp() {
  if (!supabase) { showConfigPanel(); return; }
  const email     = (document.getElementById('regEmail').value     || '').trim();
  const password  =  document.getElementById('regPassword').value  || '';
  const password2 =  document.getElementById('regPassword2').value || '';
  const errEl     =  document.getElementById('regError');
  const okEl      =  document.getElementById('regSuccess');
  if (errEl) errEl.textContent = '';
  if (okEl)  okEl.textContent  = '';

  if (!email || !password) { if (errEl) errEl.textContent = 'Заполните все поля'; return; }
  if (password !== password2) { if (errEl) errEl.textContent = 'Пароли не совпадают'; return; }
  if (password.length < 6)    { if (errEl) errEl.textContent = 'Пароль минимум 6 символов'; return; }

  showLoading('Регистрация...');
  const { data, error } = await supabase.auth.signUp({ email, password });
  hideLoading();

  if (error) { if (errEl) errEl.textContent = translateAuthError(error.message); return; }

  // Email confirmation OFF → session ready → go straight in
  if (data && data.session) {
    currentUser = data.session.user;
    await bootApp();
    return;
  }

  // Email confirmation ON → show instructions
  if (okEl) okEl.innerHTML =
    '✓ Письмо отправлено на <strong>' + email + '</strong>.<br>' +
    'Нажмите ссылку в письме, затем войдите здесь.<br><br>' +
    '<small style="color:var(--text3)">Не пришло? Проверьте Спам. ' +
    'Или отключите подтверждение: Supabase → Authentication → Providers → Email → выкл. «Confirm email».</small>';
}

async function signOut() {
  if (!supabase) return;
  await supabase.auth.signOut();
  currentUser = null;
  STATE.income = []; STATE.expenses = []; STATE.credits = [];
  document.getElementById('app').style.display = 'none';
  document.getElementById('authScreen').classList.remove('hidden');
  showAuthForms();
}

function translateAuthError(msg) {
  if (!msg) return 'Неизвестная ошибка';
  const m = msg.toLowerCase();
  if (m.includes('invalid login') || m.includes('invalid_credentials'))   return 'Неверный email или пароль';
  if (m.includes('email not confirmed'))  return 'Сначала подтвердите email — проверьте почту';
  if (m.includes('already registered') || m.includes('user already registered')) return 'Этот email уже зарегистрирован — войдите';
  if (m.includes('rate limit') || m.includes('over_email_send_rate_limit')) return 'Слишком много попыток, подождите несколько минут';
  if (m.includes('failed to fetch') || m.includes('networkerror'))         return 'Ошибка сети — проверьте URL Supabase и интернет';
  if (m.includes('invalid api key') || m.includes('apikey'))               return 'Неверный Anon Key — проверьте настройки';
  if (m.includes('signup_disabled'))  return 'Регистрация отключена в настройках Supabase';
  console.error('Auth error raw:', msg);
  return msg;
}

function setupAuthListeners() {
  if (!supabase) return;
  let appBooted = false;
  supabase.auth.onAuthStateChange(async (event, session) => {
    if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session && !appBooted) {
      appBooted = true;
      currentUser = session.user;
      await bootApp();
    } else if (event === 'SIGNED_OUT') {
      appBooted = false;
    }
  });
}

// ======================== DB OPERATIONS ========================
// Map DB row → STATE object
function rowToIncome(r) {
  return { id: r.id, amount: r.amount, company: r.company, category: r.category, date: r.date, note: r.note || '' };
}
function rowToExpense(r) {
  return { id: r.id, name: r.name, store: r.store || '', amount: r.amount, category: r.category, type: r.type, date: r.date, recurDays: r.recur_days, items: r.items };
}
function rowToCredit(r) {
  return { id: r.id, name: r.name, bank: r.bank || '', total: r.total, balance: r.balance, monthly: r.monthly, minPayment: r.min_payment, rate: r.rate, payType: r.pay_type, days: r.days, nextDate: r.next_date };
}

async function loadAllData() {
  if (!supabase || !currentUser) return;
  setSyncStatus('syncing');
  showLoading('Загрузка данных...');
  try {
    const uid = currentUser.id;
    const [incRes, expRes, credRes] = await Promise.all([
      supabase.from('income').select('*').eq('user_id', uid).order('date', { ascending: false }),
      supabase.from('expenses').select('*').eq('user_id', uid).order('date', { ascending: false }),
      supabase.from('credits').select('*').eq('user_id', uid).order('created_at', { ascending: false }),
    ]);
    STATE.income   = (incRes.data  || []).map(rowToIncome);
    STATE.expenses = (expRes.data  || []).map(rowToExpense);
    STATE.credits  = (credRes.data || []).map(rowToCredit);
    setSyncStatus('online');
  } catch(e) {
    setSyncStatus('offline');
    toast('Ошибка загрузки данных', 'error');
  }
  hideLoading();
}

async function dbInsert(table, obj) {
  setSyncStatus('syncing');
  const { error } = await supabase.from(table).insert(obj);
  setSyncStatus(error ? 'offline' : 'online');
  if (error) { toast('Ошибка сохранения: ' + error.message, 'error'); return false; }
  return true;
}

async function dbUpdate(table, id, obj) {
  setSyncStatus('syncing');
  const { error } = await supabase.from(table).update(obj).eq('id', id).eq('user_id', currentUser.id);
  setSyncStatus(error ? 'offline' : 'online');
  if (error) { toast('Ошибка обновления: ' + error.message, 'error'); return false; }
  return true;
}

async function dbDelete(table, id) {
  setSyncStatus('syncing');
  const { error } = await supabase.from(table).delete().eq('id', id).eq('user_id', currentUser.id);
  setSyncStatus(error ? 'offline' : 'online');
  if (error) { toast('Ошибка удаления: ' + error.message, 'error'); return false; }
  return true;
}

// ======================== UTILS ========================
function genId() { return Date.now().toString(36) + Math.random().toString(36).substr(2, 5); }
function fmt(n)  { return new Intl.NumberFormat('ru-KZ', { maximumFractionDigits: 0 }).format(n || 0) + ' ₸'; }
function fmtDate(s) {
  if (!s) return '—';
  return new Date(s).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
function today() { return new Date().toISOString().split('T')[0]; }
function daysUntil(dateStr) {
  const d = new Date(dateStr), now = new Date();
  d.setHours(0,0,0,0); now.setHours(0,0,0,0);
  return Math.ceil((d - now) / 86400000);
}
function getCurrentMonth() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}
function getMonthName(m) {
  return ['Янв','Фев','Мар','Апр','Май','Июн','Июл','Авг','Сен','Окт','Ноя','Дек'][parseInt(m)-1] || m;
}
function toast(msg, type = 'success') {
  const t = document.getElementById('toast');
  t.textContent = msg; t.className = 'toast show ' + type;
  setTimeout(() => { t.className = 'toast'; }, 2800);
}

// ======================== EXPORT ========================
function exportData() {
  const data = { version: 3, exportedAt: new Date().toISOString(), income: STATE.income, expenses: STATE.expenses, credits: STATE.credits };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `fintrack-backup-${today()}.json`;
  a.click(); URL.revokeObjectURL(url);
  toast('Данные экспортированы ✓');
}

// ======================== CLEAR DATA ========================
async function clearAllData() {
  if (!confirm('Удалить ВСЕ данные из базы? Это действие необратимо.')) return;
  showLoading('Удаление...');
  const uid = currentUser.id;
  await Promise.all([
    supabase.from('income').delete().eq('user_id', uid),
    supabase.from('expenses').delete().eq('user_id', uid),
    supabase.from('credits').delete().eq('user_id', uid),
  ]);
  STATE.income = []; STATE.expenses = []; STATE.credits = [];
  hideLoading(); renderAll(); toast('Данные удалены', 'error');
}

// ======================== NAVIGATION ========================
function navigate(page) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-link').forEach(a => a.classList.remove('active'));
  document.getElementById('page-' + page)?.classList.add('active');
  document.querySelector(`[data-page="${page}"]`)?.classList.add('active');
  closeSidebar(); renderPage(page);
}
function renderPage(page) {
  if (page === 'dashboard') renderDashboard();
  if (page === 'income')    renderIncome();
  if (page === 'expenses')  renderExpenses();
  if (page === 'credits')   renderCredits();
  if (page === 'analytics') renderAnalytics();
  if (page === 'advice')    renderAdvice();
}
function renderAll() {
  renderDashboard();
  const active = document.querySelector('.page.active');
  if (active) renderPage(active.id.replace('page-', ''));
}

// ======================== SIDEBAR ========================
function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('open');
  document.getElementById('overlay').classList.toggle('show');
}
function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('overlay').classList.remove('show');
}

// ======================== MODALS ========================
function openModal(id) {
  const m = document.getElementById(id);
  if (m) m.classList.add('open');
  m.querySelectorAll('input[type="date"]').forEach(i => { if (!i.value) i.value = today(); });
}
function closeModal(id) { document.getElementById(id)?.classList.remove('open'); }

document.querySelectorAll('.modal-overlay').forEach(el => {
  el.addEventListener('click', e => { if (e.target === el) el.classList.remove('open'); });
});

// ======================== INCOME ========================
async function addIncome() {
  const amount  = parseFloat(document.getElementById('incAmount').value);
  const company = document.getElementById('incCompany').value.trim();
  const category= document.getElementById('incCategory').value;
  const date    = document.getElementById('incDate').value;
  const note    = document.getElementById('incNote').value.trim();

  if (!amount || amount <= 0) return toast('Введите сумму', 'error');
  if (!company) return toast('Введите источник дохода', 'error');
  if (!date)    return toast('Выберите дату', 'error');

  const id = genId();
  const ok = await dbInsert('income', { id, user_id: currentUser.id, amount, company, category, date, note });
  if (!ok) return;
  STATE.income.unshift({ id, amount, company, category, date, note });
  closeModal('incomeModal');
  ['incAmount','incCompany','incNote'].forEach(x => document.getElementById(x).value = '');
  renderAll(); toast('Доход добавлен ✓');
}

async function deleteIncome(id) {
  if (!confirm('Удалить запись?')) return;
  const ok = await dbDelete('income', id);
  if (!ok) return;
  STATE.income = STATE.income.filter(i => i.id !== id);
  renderAll(); toast('Удалено', 'error');
}

function editIncome(id) {
  const item = STATE.income.find(i => i.id === id);
  if (!item) return;
  document.getElementById('editIncId').value     = id;
  document.getElementById('editIncAmount').value  = item.amount;
  document.getElementById('editIncCompany').value = item.company;
  document.getElementById('editIncCategory').value= item.category;
  document.getElementById('editIncDate').value    = item.date;
  document.getElementById('editIncNote').value    = item.note || '';
  openModal('editIncomeModal');
}

async function saveEditIncome() {
  const id      = document.getElementById('editIncId').value;
  const amount  = parseFloat(document.getElementById('editIncAmount').value);
  const company = document.getElementById('editIncCompany').value;
  const category= document.getElementById('editIncCategory').value;
  const date    = document.getElementById('editIncDate').value;
  const note    = document.getElementById('editIncNote').value;

  const ok = await dbUpdate('income', id, { amount, company, category, date, note });
  if (!ok) return;
  const item = STATE.income.find(i => i.id === id);
  if (item) Object.assign(item, { amount, company, category, date, note });
  closeModal('editIncomeModal'); renderAll(); toast('Сохранено ✓');
}

function renderIncome() {
  const mf = document.getElementById('incomeMonthFilter')?.value  || '';
  const sf = document.getElementById('incomeSearchFilter')?.value.toLowerCase() || '';
  let data = [...STATE.income].sort((a,b) => b.date.localeCompare(a.date));
  if (mf) data = data.filter(i => i.date.startsWith(mf));
  if (sf) data = data.filter(i => i.company.toLowerCase().includes(sf));
  const total = data.reduce((s,i) => s+i.amount, 0);

  const sumLine = document.getElementById('incomeSummaryLine');
  if (sumLine) sumLine.innerHTML = `<div class="summary-line"><span class="sum-item">Записей: <strong>${data.length}</strong></span><span class="sum-item">Итого: <strong>${fmt(total)}</strong></span></div>`;

  const container = document.getElementById('incomeTable');
  if (!container) return;
  if (!data.length) { container.innerHTML = '<div class="empty-state"><div class="empty-icon">💼</div><p>Нет записей о доходах</p></div>'; return; }

  container.innerHTML = `
    <table class="data-table">
      <thead><tr><th>Дата</th><th>Источник</th><th>Категория</th><th>Сумма</th><th></th></tr></thead>
      <tbody>${data.map(i => `<tr>
        <td>${fmtDate(i.date)}</td>
        <td><strong>${i.company}</strong>${i.note ? `<br><small style="color:var(--text3)">${i.note}</small>` : ''}</td>
        <td><span class="badge badge-green">${i.category}</span></td>
        <td class="amount-positive">${fmt(i.amount)}</td>
        <td><button class="action-btn" onclick="editIncome('${i.id}')">✏</button><button class="action-btn del" onclick="deleteIncome('${i.id}')">✕</button></td>
      </tr>`).join('')}</tbody>
    </table>`;
}

// ======================== EXPENSES ========================
document.getElementById('expType')?.addEventListener('change', function() {
  document.getElementById('recurringFields').style.display = this.value === 'recurring' ? 'block' : 'none';
});
document.getElementById('credPayType')?.addEventListener('change', function() {
  document.getElementById('credDaysField').style.display = this.value === 'days' ? 'block' : 'none';
});

function switchExpTab(tab, btn) {
  document.querySelectorAll('.exp-tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('#expenseModal .tab').forEach(t => t.classList.remove('active'));
  document.getElementById('expTab-' + tab)?.classList.add('active');
  btn.classList.add('active');
}

function addItemRow() {
  const list = document.getElementById('itemsList');
  const row = document.createElement('div');
  row.className = 'item-row';
  row.innerHTML = `<input type="text" placeholder="Название" class="item-name"><input type="number" placeholder="₸" class="item-price" min="0" oninput="updateItemsTotal()"><input type="number" placeholder="кол." class="item-qty" min="1" value="1" oninput="updateItemsTotal()"><button onclick="removeItemRow(this)" class="btn-remove">✕</button>`;
  list.appendChild(row);
}
function removeItemRow(btn) { btn.closest('.item-row').remove(); updateItemsTotal(); }
function updateItemsTotal() {
  let total = 0;
  document.querySelectorAll('.item-row').forEach(row => {
    const p = parseFloat(row.querySelector('.item-price')?.value) || 0;
    const q = parseFloat(row.querySelector('.item-qty')?.value) || 1;
    total += p * q;
  });
  document.getElementById('itemsTotal').textContent = 'Итого: ' + fmt(total);
}

async function addExpense() {
  const activeTab = document.querySelector('.exp-tab.active')?.id;
  let expObj = null;

  if (activeTab === 'expTab-manual') {
    const name     = document.getElementById('expName').value.trim();
    const store    = document.getElementById('expStore').value.trim();
    const amount   = parseFloat(document.getElementById('expAmount').value);
    const category = document.getElementById('expCategory').value;
    const type     = document.getElementById('expType').value;
    const date     = document.getElementById('expDate').value;
    const recurDays= parseInt(document.getElementById('expRecurDays').value) || 30;
    if (!name)              return toast('Введите название', 'error');
    if (!amount || amount <= 0) return toast('Введите сумму', 'error');
    if (!date)              return toast('Выберите дату', 'error');
    expObj = { name, store, amount, category, type, date, recur_days: type==='recurring' ? recurDays : null, items: null };
    document.getElementById('expName').value = ''; document.getElementById('expStore').value = ''; document.getElementById('expAmount').value = '';

  } else if (activeTab === 'expTab-items') {
    const store = document.getElementById('itemsStore').value.trim();
    const date  = document.getElementById('itemsDate').value;
    const rows  = document.querySelectorAll('.item-row');
    const items = [];
    rows.forEach(row => {
      const n = row.querySelector('.item-name')?.value.trim();
      const p = parseFloat(row.querySelector('.item-price')?.value) || 0;
      const q = parseFloat(row.querySelector('.item-qty')?.value) || 1;
      if (n && p > 0) items.push({ name: n, price: p, qty: q });
    });
    if (!items.length) return toast('Добавьте хотя бы одну позицию', 'error');
    if (!date) return toast('Выберите дату', 'error');
    const total = items.reduce((s,i) => s+i.price*i.qty, 0);
    expObj = { name: store || 'Покупка по позициям', store, amount: total, category: 'Продукты', type: 'once', date, recur_days: null, items };
  } else {
    return toast('Сначала заполните форму', 'error');
  }

  const id = genId();
  const ok = await dbInsert('expenses', { id, user_id: currentUser.id, ...expObj });
  if (!ok) return;
  STATE.expenses.unshift(rowToExpense({ id, ...expObj, recur_days: expObj.recur_days }));
  closeModal('expenseModal'); renderAll(); toast('Расход добавлен ✓');
}

async function deleteExpense(id) {
  if (!confirm('Удалить запись?')) return;
  const ok = await dbDelete('expenses', id);
  if (!ok) return;
  STATE.expenses = STATE.expenses.filter(e => e.id !== id);
  renderAll(); toast('Удалено', 'error');
}

function editExpense(id) {
  const item = STATE.expenses.find(e => e.id === id);
  if (!item) return;
  document.getElementById('editExpId').value       = id;
  document.getElementById('editExpName').value     = item.name;
  document.getElementById('editExpStore').value    = item.store || '';
  document.getElementById('editExpAmount').value   = item.amount;
  document.getElementById('editExpCategory').value = item.category;
  document.getElementById('editExpDate').value     = item.date;
  openModal('editExpenseModal');
}

async function saveEditExpense() {
  const id       = document.getElementById('editExpId').value;
  const name     = document.getElementById('editExpName').value;
  const store    = document.getElementById('editExpStore').value;
  const amount   = parseFloat(document.getElementById('editExpAmount').value);
  const category = document.getElementById('editExpCategory').value;
  const date     = document.getElementById('editExpDate').value;
  const ok = await dbUpdate('expenses', id, { name, store, amount, category, date });
  if (!ok) return;
  const item = STATE.expenses.find(e => e.id === id);
  if (item) Object.assign(item, { name, store, amount, category, date });
  closeModal('editExpenseModal'); renderAll(); toast('Сохранено ✓');
}

function renderExpenses() {
  const mf  = document.getElementById('expMonthFilter')?.value   || '';
  const cf  = document.getElementById('expCategoryFilter')?.value || '';
  const sf  = document.getElementById('expSearchFilter')?.value.toLowerCase() || '';

  const cats = [...new Set(STATE.expenses.map(e => e.category))].sort();
  const catSelect = document.getElementById('expCategoryFilter');
  if (catSelect && catSelect.options.length <= 1) {
    cats.forEach(c => { const o = document.createElement('option'); o.value=c; o.textContent=c; catSelect.appendChild(o); });
  }

  let data = [...STATE.expenses].sort((a,b) => b.date.localeCompare(a.date));
  if (mf) data = data.filter(e => e.date.startsWith(mf));
  if (cf) data = data.filter(e => e.category === cf);
  if (sf) data = data.filter(e => e.name.toLowerCase().includes(sf) || (e.store||'').toLowerCase().includes(sf));

  const total     = data.reduce((s,e) => s+e.amount, 0);
  const recurring = data.filter(e => e.type==='recurring').reduce((s,e) => s+e.amount, 0);

  const sumLine = document.getElementById('expSummaryLine');
  if (sumLine) sumLine.innerHTML = `<div class="summary-line"><span class="sum-item">Записей: <strong>${data.length}</strong></span><span class="sum-item">Итого: <strong>${fmt(total)}</strong></span><span class="sum-item">Регулярные: <strong>${fmt(recurring)}</strong></span></div>`;

  const container = document.getElementById('expTable');
  if (!container) return;
  if (!data.length) { container.innerHTML = '<div class="empty-state"><div class="empty-icon">🛒</div><p>Нет записей о расходах</p></div>'; }
  else {
    container.innerHTML = `
      <table class="data-table">
        <thead><tr><th>Дата</th><th>Название</th><th>Категория</th><th>Тип</th><th>Сумма</th><th></th></tr></thead>
        <tbody>${data.map(e => `<tr>
          <td>${fmtDate(e.date)}</td>
          <td><strong>${e.name}</strong>${e.store ? `<br><small style="color:var(--text3)">${e.store}</small>` : ''}${e.items ? `<br><small style="color:var(--accent)">${e.items.length} позиций</small>` : ''}</td>
          <td><span class="badge">${e.category}</span></td>
          <td>${e.type==='recurring' ? '<span class="badge badge-purple">⟳ Регул.</span>' : '<span class="badge">Разовая</span>'}</td>
          <td class="amount-negative">${fmt(e.amount)}</td>
          <td><button class="action-btn" onclick="editExpense('${e.id}')">✏</button><button class="action-btn del" onclick="deleteExpense('${e.id}')">✕</button></td>
        </tr>`).join('')}</tbody>
      </table>`;
  }
  renderExpensesPie(mf);
}

let pieChartInst = null;
function renderExpensesPie(monthFilter) {
  const monthData = monthFilter ? STATE.expenses.filter(e => e.date.startsWith(monthFilter)) : STATE.expenses;
  const byCategory = {};
  monthData.forEach(e => { byCategory[e.category] = (byCategory[e.category]||0) + e.amount; });
  const sorted = Object.entries(byCategory).sort((a,b) => b[1]-a[1]);
  const labels = sorted.map(s => s[0]), values = sorted.map(s => s[1]);
  const total  = values.reduce((s,v) => s+v, 0);
  const colors = ['#4f8bff','#7c5cfc','#22c55e','#f59e0b','#f43f5e','#06b6d4','#ec4899','#84cc16','#f97316','#a855f7'];

  const canvas = document.getElementById('pieChart');
  if (!canvas) return;
  if (pieChartInst) pieChartInst.destroy();
  if (!labels.length) { document.getElementById('categoryBreakdown').innerHTML = ''; return; }

  pieChartInst = new Chart(canvas, {
    type: 'doughnut',
    data: { labels, datasets: [{ data: values, backgroundColor: colors.slice(0, labels.length), borderWidth: 0, hoverOffset: 8 }] },
    options: { responsive: true, plugins: { legend: { position: 'right', labels: { color: '#8a90a8', font: { family: 'Onest' }, padding: 16 } }, tooltip: { callbacks: { label: ctx => ` ${fmt(ctx.raw)} (${((ctx.raw/total)*100).toFixed(1)}%)` } } }, cutout: '70%' }
  });

  const bd = document.getElementById('categoryBreakdown');
  if (bd) bd.innerHTML = sorted.map((s,i) => `<div class="cat-bar-row"><div class="cat-bar-label"><span class="cat-bar-name" style="color:${colors[i]}">${s[0]}</span><span class="cat-bar-amount">${fmt(s[1])}</span></div><div class="cat-bar-bg"><div class="cat-bar-fill" style="width:${((s[1]/total)*100).toFixed(1)}%;background:${colors[i]}"></div></div></div>`).join('');
}

// ======================== CREDITS ========================
async function addCredit() {
  const name       = document.getElementById('credName').value.trim();
  const bank       = document.getElementById('credBank').value.trim();
  const total      = parseFloat(document.getElementById('credTotal').value);
  const balance    = parseFloat(document.getElementById('credBalance').value) || total;
  const monthly    = parseFloat(document.getElementById('credMonthly').value) || 0;
  const minPayment = parseFloat(document.getElementById('credMinPayment').value) || monthly;
  const rate       = parseFloat(document.getElementById('credRate').value) || 0;
  const payType    = document.getElementById('credPayType').value;
  const days       = parseInt(document.getElementById('credDays').value) || 30;
  const nextDate   = document.getElementById('credNextDate').value;

  if (!name)     return toast('Введите название', 'error');
  if (!total)    return toast('Введите общий долг', 'error');
  if (!nextDate) return toast('Выберите дату платежа', 'error');

  const id = genId();
  const ok = await dbInsert('credits', { id, user_id: currentUser.id, name, bank, total, balance, monthly, min_payment: minPayment, rate, pay_type: payType, days, next_date: nextDate });
  if (!ok) return;
  STATE.credits.unshift({ id, name, bank, total, balance, monthly, minPayment, rate, payType, days, nextDate });
  closeModal('creditModal');
  ['credName','credBank','credTotal','credBalance','credMonthly','credMinPayment','credRate','credDays','credNextDate'].forEach(x => { const el=document.getElementById(x); if(el) el.value=''; });
  renderAll(); toast('Кредит добавлен ✓');
}

async function deleteCredit(id) {
  if (!confirm('Удалить кредит?')) return;
  const ok = await dbDelete('credits', id);
  if (!ok) return;
  STATE.credits = STATE.credits.filter(c => c.id !== id);
  renderAll(); toast('Удалено', 'error');
}

function renderCredits() {
  const container = document.getElementById('creditCards');
  if (!container) return;
  if (!STATE.credits.length) { container.innerHTML = '<div class="empty-state"><div class="empty-icon">🏦</div><p>Нет активных кредитов</p></div>'; return; }

  container.innerHTML = STATE.credits.map(c => {
    const pct = c.total > 0 ? Math.round(((c.total - c.balance) / c.total) * 100) : 0;
    const du  = daysUntil(c.nextDate);
    const duClass = du < 0 ? 'urgent' : du <= 5 ? 'soon' : 'ok';
    const duLabel = du < 0 ? `Просрочен на ${Math.abs(du)} дн.` : du === 0 ? 'Сегодня!' : `Через ${du} дн.`;
    return `<div class="credit-card-item">
      <div class="credit-card-header">
        <div><div class="credit-name">${c.name}</div><div class="credit-bank">${c.bank||'—'}${c.rate ? ` · ${c.rate}% годовых` : ''}</div></div>
        <div class="credit-actions"><button class="action-btn del" onclick="deleteCredit('${c.id}')">✕ Удалить</button></div>
      </div>
      <div class="credit-stats">
        <div><div class="credit-stat-label">Остаток долга</div><div class="credit-stat-val" style="color:var(--red)">${fmt(c.balance)}</div></div>
        <div><div class="credit-stat-label">Ежемес. платёж</div><div class="credit-stat-val" style="color:var(--accent)">${fmt(c.monthly)}</div></div>
        <div><div class="credit-stat-label">Мин. платёж</div><div class="credit-stat-val" style="color:var(--yellow)">${fmt(c.minPayment)}</div></div>
      </div>
      <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
      <div class="credit-next-payment">
        <span>Погашено: ${pct}% из ${fmt(c.total)}</span>
        <span class="payment-due ${duClass}">📅 ${fmtDate(c.nextDate)} · ${duLabel}</span>
      </div>
    </div>`;
  }).join('');
}

// ======================== DASHBOARD ========================
let barChartInst = null;
function renderDashboard() {
  document.getElementById('currentDate').textContent = new Date().toLocaleDateString('ru-RU', { weekday:'long', year:'numeric', month:'long', day:'numeric' });
  const cm = getCurrentMonth();
  const mi = STATE.income.filter(i => i.date.startsWith(cm)).reduce((s,i) => s+i.amount, 0);
  const me = STATE.expenses.filter(e => e.date.startsWith(cm)).reduce((s,e) => s+e.amount, 0);
  const td = STATE.credits.reduce((s,c) => s+(c.balance||0), 0);
  const bal = mi - me;

  document.getElementById('summaryGrid').innerHTML = `
    <div class="summary-card green"><div class="summary-label">Доходы (месяц)</div><div class="summary-value">${fmt(mi)}</div><div class="summary-sub">${STATE.income.filter(i=>i.date.startsWith(cm)).length} записей</div></div>
    <div class="summary-card red"><div class="summary-label">Расходы (месяц)</div><div class="summary-value">${fmt(me)}</div><div class="summary-sub">${STATE.expenses.filter(e=>e.date.startsWith(cm)).length} записей</div></div>
    <div class="summary-card ${bal>=0?'blue':'red'}"><div class="summary-label">Баланс (месяц)</div><div class="summary-value">${bal>=0?'+':''}${fmt(bal)}</div><div class="summary-sub">${bal>=0?'Профицит':'Дефицит'}</div></div>
    <div class="summary-card yellow"><div class="summary-label">Общий долг</div><div class="summary-value">${fmt(td)}</div><div class="summary-sub">${STATE.credits.length} кредитов</div></div>`;

  const allTx = [...STATE.income.map(i=>({...i,_type:'income'})),...STATE.expenses.map(e=>({...e,_type:'expense'}))].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,8);
  const recentList = document.getElementById('recentList');
  if (recentList) recentList.innerHTML = allTx.length
    ? allTx.map(t => `<div class="recent-item"><div><div class="recent-name">${t._type==='income'?t.company:t.name}</div><div class="recent-meta">${fmtDate(t.date)} · ${t._type==='income'?t.category:t.store||t.category}</div></div><span class="${t._type==='income'?'amount-positive':'amount-negative'}">${t._type==='income'?'+':'-'}${fmt(t.amount)}</span></div>`).join('')
    : '<div class="empty-state"><div class="empty-icon">📊</div><p>Нет операций</p></div>';

  const csl = document.getElementById('creditsSummaryList');
  if (csl) csl.innerHTML = !STATE.credits.length
    ? '<div class="empty-state"><div class="empty-icon">✅</div><p>Нет активных кредитов</p></div>'
    : [...STATE.credits].sort((a,b)=>a.nextDate.localeCompare(b.nextDate)).map(c => {
        const du = daysUntil(c.nextDate);
        return `<div class="recent-item"><div><div class="recent-name">${c.name}</div><div class="recent-meta">${fmtDate(c.nextDate)} · ${du<=0?'Просрочен!':'через '+du+' дн.'}</div></div><span class="amount-neutral">${fmt(c.monthly)}</span></div>`;
      }).join('');

  renderBarChart();
}

function renderBarChart() {
  const months = [];
  for (let i=5;i>=0;i--) { const d=new Date(); d.setMonth(d.getMonth()-i); months.push(d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')); }
  const incData = months.map(m => STATE.income.filter(i=>i.date.startsWith(m)).reduce((s,i)=>s+i.amount,0));
  const expData = months.map(m => STATE.expenses.filter(e=>e.date.startsWith(m)).reduce((s,e)=>s+e.amount,0));
  const canvas = document.getElementById('barChart');
  if (!canvas) return;
  if (barChartInst) barChartInst.destroy();
  barChartInst = new Chart(canvas, {
    type: 'bar',
    data: { labels: months.map(m=>getMonthName(m.split('-')[1])), datasets: [{ label:'Доходы', data:incData, backgroundColor:'rgba(34,197,94,0.7)', borderRadius:6 },{ label:'Расходы', data:expData, backgroundColor:'rgba(244,63,94,0.7)', borderRadius:6 }] },
    options: { responsive:true, plugins:{ legend:{labels:{color:'#8a90a8',font:{family:'Onest'}}}, tooltip:{callbacks:{label:ctx=>` ${fmt(ctx.raw)}`}} }, scales:{ x:{ticks:{color:'#8a90a8'},grid:{color:'rgba(30,35,48,0.8)'}}, y:{ticks:{color:'#8a90a8',callback:v=>fmt(v)},grid:{color:'rgba(30,35,48,0.8)'}} } }
  });
}

// ======================== ANALYTICS ========================
let savingsChartInst=null, trendChartInst=null;
function renderAnalytics() {
  const months=[];
  for(let i=11;i>=0;i--){const d=new Date();d.setMonth(d.getMonth()-i);months.push(d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'));}
  const incArr = months.map(m=>STATE.income.filter(i=>i.date.startsWith(m)).reduce((s,i)=>s+i.amount,0));
  const expArr = months.map(m=>STATE.expenses.filter(e=>e.date.startsWith(m)).reduce((s,e)=>s+e.amount,0));
  const savArr = incArr.map((v,i)=>v-expArr[i]);
  const labels = months.map(m=>getMonthName(m.split('-')[1]));

  const savCanvas = document.getElementById('savingsChart');
  if(savCanvas){if(savingsChartInst)savingsChartInst.destroy();savingsChartInst=new Chart(savCanvas,{type:'line',data:{labels,datasets:[{label:'Сбережения',data:savArr,borderColor:'#4f8bff',backgroundColor:'rgba(79,139,255,0.1)',fill:true,tension:0.4,pointRadius:4,pointBackgroundColor:'#4f8bff'}]},options:{responsive:true,plugins:{legend:{display:false},tooltip:{callbacks:{label:ctx=>` ${fmt(ctx.raw)}`}}},scales:{x:{ticks:{color:'#8a90a8'},grid:{color:'rgba(30,35,48,0.8)'}},y:{ticks:{color:'#8a90a8',callback:v=>fmt(v)},grid:{color:'rgba(30,35,48,0.8)'}}}}});}
  const trendCanvas = document.getElementById('trendChart');
  if(trendCanvas){if(trendChartInst)trendChartInst.destroy();trendChartInst=new Chart(trendCanvas,{type:'line',data:{labels,datasets:[{label:'Доходы',data:incArr,borderColor:'#22c55e',tension:0.4,fill:false,pointRadius:3},{label:'Расходы',data:expArr,borderColor:'#f43f5e',tension:0.4,fill:false,pointRadius:3}]},options:{responsive:true,plugins:{legend:{labels:{color:'#8a90a8'}},tooltip:{callbacks:{label:ctx=>` ${fmt(ctx.raw)}`}}},scales:{x:{ticks:{color:'#8a90a8'},grid:{color:'rgba(30,35,48,0.8)'}},y:{ticks:{color:'#8a90a8',callback:v=>fmt(v)},grid:{color:'rgba(30,35,48,0.8)'}}}}});}

  const byCategory={};STATE.expenses.forEach(e=>{byCategory[e.category]=(byCategory[e.category]||0)+e.amount;});
  const sorted=Object.entries(byCategory).sort((a,b)=>b[1]-a[1]).slice(0,7);
  const maxVal=sorted[0]?.[1]||1;
  const colors=['#4f8bff','#7c5cfc','#22c55e','#f59e0b','#f43f5e','#06b6d4','#ec4899'];
  const topCatDiv=document.getElementById('topCategories');
  if(topCatDiv)topCatDiv.innerHTML=sorted.map((s,i)=>`<div class="cat-bar-row"><div class="cat-bar-label"><span class="cat-bar-name">${s[0]}</span><span class="cat-bar-amount">${fmt(s[1])}</span></div><div class="cat-bar-bg"><div class="cat-bar-fill" style="width:${((s[1]/maxVal)*100).toFixed(1)}%;background:${colors[i]}"></div></div></div>`).join('')||'<div class="empty-state"><p>Нет данных</p></div>';

  const allI=STATE.income.reduce((s,i)=>s+i.amount,0);
  const allE=STATE.expenses.reduce((s,e)=>s+e.amount,0);
  const avgMI=incArr.filter(v=>v>0).reduce((s,v,_,a)=>s+v/a.length,0);
  const avgME=expArr.filter(v=>v>0).reduce((s,v,_,a)=>s+v/a.length,0);
  const savRate=allI>0?((allI-allE)/allI*100).toFixed(1):0;
  const td=STATE.credits.reduce((s,c)=>s+c.balance,0);
  const md=document.getElementById('keyMetrics');
  if(md)md.innerHTML=[['Всего доходов',fmt(allI),'var(--green)'],['Всего расходов',fmt(allE),'var(--red)'],['Ср. доход/мес',fmt(avgMI),'var(--accent)'],['Ср. расход/мес',fmt(avgME),'var(--text)'],['Норма сбережений',savRate+'%',parseFloat(savRate)>=20?'var(--green)':parseFloat(savRate)>=10?'var(--yellow)':'var(--red)'],['Общий долг',fmt(td),td>0?'var(--red)':'var(--green)']].map(([l,v,c])=>`<div class="metric-row"><span class="metric-label">${l}</span><span class="metric-val" style="color:${c}">${v}</span></div>`).join('');
}

// ======================== ADVICE ========================
function renderAdvice() {
  const container = document.getElementById('adviceList');
  if (!container) return;
  const advices = generateAdvices();
  if (!advices.length) { container.innerHTML = '<div class="empty-state"><div class="empty-icon">🎉</div><p>Добавьте данные для получения советов</p></div>'; return; }
  container.innerHTML = advices.map(a=>`<div class="advice-card"><div class="advice-icon">${a.icon}</div><div class="advice-content"><div class="advice-priority priority-${a.priority}">${a.priority==='high'?'Важно':a.priority==='medium'?'Рекомендация':'Совет'}</div><h4>${a.title}</h4><p>${a.text}</p></div></div>`).join('');
}

function generateAdvices() {
  const advices=[];
  const cm=getCurrentMonth();
  const mi=STATE.income.filter(i=>i.date.startsWith(cm)).reduce((s,i)=>s+i.amount,0);
  const me=STATE.expenses.filter(e=>e.date.startsWith(cm)).reduce((s,e)=>s+e.amount,0);
  const bal=mi-me, td=STATE.credits.reduce((s,c)=>s+c.balance,0);
  const savRate=mi>0?(bal/mi)*100:0;
  const upcoming=STATE.credits.filter(c=>daysUntil(c.nextDate)<=7);
  if(upcoming.length>0&&bal>0){const u=upcoming[0];advices.push({icon:'⚠️',priority:'high',title:`Срочный платёж: ${u.name}`,text:`Через ${daysUntil(u.nextDate)} дней необходимо внести минимальный платёж ${fmt(u.minPayment)} по кредиту "${u.name}". Убедитесь, что средства зарезервированы.`});}
  if(mi>0&&savRate<10)advices.push({icon:'📉',priority:'high',title:'Низкая норма сбережений',text:`Вы сберегаете только ${savRate.toFixed(1)}% дохода. Рекомендуется минимум 20%. Попробуйте правило 50/30/20: 50% на нужды, 30% на желания, 20% на сбережения.`});
  else if(mi>0&&savRate>=20)advices.push({icon:'🏆',priority:'low',title:'Отличная норма сбережений!',text:`Вы сберегаете ${savRate.toFixed(1)}% дохода — выше рекомендованного минимума 20%. Рассмотрите инвестирование части средств.`});
  if(STATE.credits.length>=2&&bal>0){const noUrgent=STATE.credits.filter(c=>daysUntil(c.nextDate)>7);if(noUrgent.length>0){const h=[...noUrgent].sort((a,b)=>b.rate-a.rate)[0];if(h)advices.push({icon:'🎯',priority:'medium',title:'Стратегия "лавина долгов"',text:`Направьте свободные средства (${fmt(bal)}) на кредит "${h.name}" (${h.rate}% годовых) — самый дорогой долг. Ближайшие платежи по другим кредитам учтены.`});}}
  const byCategory={};STATE.expenses.filter(e=>e.date.startsWith(cm)).forEach(e=>{byCategory[e.category]=(byCategory[e.category]||0)+e.amount;});
  const topCat=Object.entries(byCategory).sort((a,b)=>b[1]-a[1])[0];
  if(topCat&&mi>0&&topCat[1]/mi>0.4)advices.push({icon:'🔍',priority:'medium',title:`Большие расходы на "${topCat[0]}"`,text:`Категория "${topCat[0]}" составляет ${((topCat[1]/mi)*100).toFixed(1)}% дохода (${fmt(topCat[1])}). Проанализируйте, можно ли сократить.`});
  const totalS=STATE.income.reduce((s,i)=>s+i.amount,0)-STATE.expenses.reduce((s,e)=>s+e.amount,0);
  if(me>0&&totalS<me*3)advices.push({icon:'🛡️',priority:'medium',title:'Создайте подушку безопасности',text:`Рекомендуется резервный фонд на 3-6 месяцев расходов. Ваша цель: ${fmt(me*6)}. Начните откладывать хотя бы 5-10% ежемесячно.`});
  const recurTotal=STATE.expenses.filter(e=>e.type==='recurring').reduce((s,e)=>s+e.amount,0);
  if(recurTotal>0&&mi>0&&recurTotal/mi>0.5)advices.push({icon:'🔄',priority:'medium',title:'Высокие регулярные расходы',text:`Регулярные расходы — ${((recurTotal/mi)*100).toFixed(1)}% дохода (${fmt(recurTotal)}). Пересмотрите подписки.`});
  if(mi>0&&td>mi*12)advices.push({icon:'⚡',priority:'high',title:'Высокое соотношение долга к доходу',text:`Общий долг (${fmt(td)}) превышает годовой доход. Сфокусируйтесь на погашении. Избегайте новых кредитов.`});
  if(!STATE.income.length) advices.push({icon:'💡',priority:'low',title:'Начните вести учёт доходов',text:'Добавьте источники дохода для точного финансового анализа.'});
  if(!STATE.expenses.length) advices.push({icon:'💡',priority:'low',title:'Фиксируйте все расходы',text:'Даже небольшие покупки стоит записывать — часто именно они составляют большую долю бюджета.'});
  return advices.slice(0,8);
}

// ======================== FILE / CAMERA ========================
function processReceiptImage(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    document.getElementById('qrPreview').innerHTML = `<img src="${e.target.result}" alt="Чек" style="max-width:100%;border-radius:8px;margin:12px auto;display:block;max-height:200px">`;
    document.getElementById('qrResult').innerHTML = `<div style="background:var(--bg3);border-radius:8px;padding:12px;margin-top:8px"><p style="color:var(--yellow);margin-bottom:8px">📷 Фото получено</p><p style="font-size:0.82rem;color:var(--text2)">Введите данные вручную.</p><button class="btn-secondary small" style="margin-top:8px" onclick="switchExpTab('manual',document.querySelector('#expenseModal .tab'))">Ручной ввод</button></div>`;
  };
  reader.readAsDataURL(file);
}
function handleFileDrop(event) { event.preventDefault(); const f=event.dataTransfer.files[0]; if(f) processFile(f); }
function handleFileUpload(event) { const f=event.target.files[0]; if(f) processFile(f); }
function processFile(file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      let parsed=[];
      if(file.name.endsWith('.json')){ const j=JSON.parse(e.target.result); parsed=Array.isArray(j)?j:[j]; }
      else { const lines=e.target.result.split('\n').filter(l=>l.trim()); if(lines[0].toLowerCase().includes('название'))lines.shift(); lines.forEach(line=>{ const p=line.split(',').map(s=>s.trim().replace(/"/g,'')); if(p.length>=3)parsed.push({name:p[0]||'Без названия',store:p[1]||'',amount:parseFloat(p[2])||0,category:p[3]||'Другое',date:p[4]||today()}); }); }
      const valid=parsed.filter(p=>p.amount>0);
      const total=valid.reduce((s,p)=>s+p.amount,0);
      document.getElementById('fileResult').innerHTML=`<div style="background:var(--bg3);border-radius:8px;padding:12px"><p style="color:var(--green);margin-bottom:8px">✓ Найдено ${valid.length} записей на сумму ${fmt(total)}</p><button class="btn-primary small" onclick='importFromFile(${JSON.stringify(valid)})'>Импортировать все</button></div>`;
    } catch(err) { document.getElementById('fileResult').innerHTML=`<p style="color:var(--red)">Ошибка: ${err.message}</p>`; }
  };
  reader.readAsText(file,'UTF-8');
}
async function importFromFile(items) {
  showLoading('Импорт...');
  for (const item of items) {
    const id=genId();
    await dbInsert('expenses',{id,user_id:currentUser.id,name:item.name||'Импорт',store:item.store||'',amount:item.amount,category:item.category||'Другое',type:'once',date:item.date||today(),recur_days:null,items:null});
    STATE.expenses.unshift({id,name:item.name||'Импорт',store:item.store||'',amount:item.amount,category:item.category||'Другое',type:'once',date:item.date||today(),recurDays:null,items:null});
  }
  hideLoading(); closeModal('expenseModal'); renderAll(); toast(`Импортировано ${items.length} записей ✓`);
}

// ======================== INIT ========================
document.querySelectorAll('.nav-link').forEach(link => {
  link.addEventListener('click', e => { e.preventDefault(); navigate(link.dataset.page); });
});
document.getElementById('mobileAddBtn')?.addEventListener('click', () => {
  const active = document.querySelector('.page.active')?.id||'';
  if(active.includes('income'))openModal('incomeModal');
  else if(active.includes('expense'))openModal('expenseModal');
  else if(active.includes('credit'))openModal('creditModal');
  else openModal('expenseModal');
});

window.addEventListener('load', async () => {
  const curMonth = getCurrentMonth();
  ['incomeMonthFilter','expMonthFilter'].forEach(id => { const el=document.getElementById(id); if(el) el.value=curMonth; });

  // Wire up buttons (not onclick attrs to avoid conflicts)
  document.getElementById('btnSaveConfig')  ?.addEventListener('click', saveConfig);
  document.getElementById('btnSignIn')      ?.addEventListener('click', signIn);
  document.getElementById('btnSignUp')      ?.addEventListener('click', signUp);
  document.getElementById('btnReconfigure') ?.addEventListener('click', showConfigPanel);

  // Enter key support
  document.getElementById('loginPassword')?.addEventListener('keydown', e => { if (e.key === 'Enter') signIn(); });
  document.getElementById('regPassword2') ?.addEventListener('keydown', e => { if (e.key === 'Enter') signUp(); });

  const ok = initSupabase();

  if (!ok) {
    showConfigPanel();
    hideLoading();
    return;
  }

  // Config is saved → show forms
  showAuthForms();
  showLoading('Проверка сессии...');

  // Register listeners before checking session
  setupAuthListeners();

  const { data: { session } } = await supabase.auth.getSession();
  if (session) {
    currentUser = session.user;
    await bootApp();
  } else {
    hideLoading();
  }
});

async function bootApp() {
  document.getElementById('authScreen').classList.add('hidden');
  document.getElementById('app').style.display = 'flex';
  const badge = document.getElementById('userBadge');
  if (badge) badge.textContent = '👤 ' + (currentUser.email || '').split('@')[0];
  await loadAllData();
  navigate('dashboard');
}
