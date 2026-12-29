const C = window.APP_CONFIG || { firebase: {} };
export const DEMO = !C.firebase?.apiKey;
export const API_URL = C.uploadUrl || '';
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const uid = p => p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const today = () => new Date().toLocaleDateString('en-CA');
export const dmy = s => {
  if (!s) return '';
  const m = String(s).slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(s);
};
export const chip = st => `<span class="chip bg-${st.tone} text-on-${st.tone}">${esc(st.text)}</span>`;
export const empty = t => `<div class="card text-center text-muted">${t}</div>`;

const FALLBACK_RATES = { vat: 14, ins: 0, labor: 0, laborAdd: 0, round: 1 };
const getRates = () => globalThis.DEFAULT_RATES || FALLBACK_RATES;
const fmtMoney = v => (typeof globalThis.money === 'function'
  ? globalThis.money(v)
  : (parseFloat(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

export const stat = (label, value, cls = '') => `<div class="card"><div class="text-xs text-muted">${label}</div><div class="num text-xl font-bold ${cls}">${fmtMoney(value)} <span class="text-sm">ج.م</span></div></div>`;
export const table = (heads, rows, none = 'لا يوجد بيانات بعد.') => `<div class="overflow-x-auto"><table class="tbl"><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.join('') : `<tr><td colspan="${heads.length}" class="text-center text-muted">${none}</td></tr>`}</tbody></table></div>`;
export const driveUrl = a => /^https:\/\//.test(a?.url || '') ? a.url : '#';
export const ATTACH = { extract: 'المستخلص', ins: 'شهادة تأمينات', insurance: 'شهادة تأمينات', labor: 'شهادة عمالة' };
export const balanceLabel = b => b >= 0 ? 'الباقي لمصطفى' : 'الباقي لماجيك';
export const attachLinks = e => (e.attachments || []).map(a => `<a class="btn btn-o" target="_blank" rel="noopener" href="${esc(driveUrl(a))}">📎 ${ATTACH[a.kind] || 'مرفق'}: ${esc(a.name)}</a>`).join(' ');

/* ---------- البيانات ---------- */
export const db = { ops: [], extracts: [], payments: [], invoices: [], users: [], log: [], requests: [], logConfig: { mode: 'all', viewers: [], users: [] }, rates: getRates() };
export let me = null;
export const can = k => !!me && (me.owner || !!me.perms?.[k]);
export const canOp = id => !!me && (me.owner || !me.perms?.ops?.length || me.perms.ops.includes(id));

let fb, auth, store, onChange = () => {}, onError = (m, e) => {
  const box = document.querySelector('#err');
  document.querySelector('#boot')?.remove();
  if (!box) return toast(m);
  box.hidden = false; box.textContent = m + (e?.code ? ' — (' + e.code + ')' : '');
};
const DKEY = 'mizaniya_demo_v1';
const SKEY = 'mizaniya_demo_me_v1';
const demoRead = () => { try { return JSON.parse(localStorage.getItem(DKEY)) || {}; } catch { return {}; } };
function demoApply() {
  const d = demoRead();
  for (const k of ['ops', 'extracts', 'payments', 'invoices', 'users', 'log', 'requests']) db[k] = d[k] || [];
  db.logConfig = d.logConfig || { mode: 'all', viewers: [], users: [] };
  db.rates = d.rates || getRates();
}

export async function init({ change, needAuth } = {}) {
  onChange = () => { db.log.sort((a, b) => (b.at || '').localeCompare(a.at || '')); $('#boot')?.remove(); change?.(); };
  if (DEMO) {
    demoApply();
    try { me = JSON.parse(sessionStorage.getItem(SKEY)); } catch { me = null; }
    if (me && !me.owner) {
      const u = db.users.find(x => x.id === me.uid);
      me = u && !u.disabled ? { ...u, uid: u.id } : null;
    }
    addEventListener('storage', () => { demoApply(); onChange(); });
    onChange();
    return;
  }
  const V = 'https://www.gstatic.com/firebasejs/10.12.2/';
  let app, a, f;
  try { [app, a, f] = await Promise.all([import(V + 'firebase-app.js'), import(V + 'firebase-auth.js'), import(V + 'firebase-firestore.js')]); }
  catch (e) { return onError('مش قادر أحمل Firebase. راجع النت.', e); }
  fb = { app, a, f };
  const inst = app.initializeApp(C.firebase);
  auth = a.getAuth(inst);
  store = f.getFirestore(inst);

  let alerted = false;
  const notifyReadError = () => {
    if (alerted) return;
    alerted = true;
    onError('مش قادر أقرأ البيانات من Firebase. راجع القواعد (firestore.rules).');
  };

  const watch = col => f.onSnapshot(
    f.collection(store, col),
    s => { db[col] = s.docs.map(d => ({ ...d.data(), id: d.id })); onChange(); },
    notifyReadError
  );

  const watchMyRequests = uidVal => f.onSnapshot(
    f.query(f.collection(store, 'requests'), f.where('by', '==', uidVal)),
    s => { db.requests = s.docs.map(d => ({ ...d.data(), id: d.id })); onChange(); },
    notifyReadError
  );

  ['ops', 'extracts'].forEach(watch);
  f.onSnapshot(f.doc(store, 'settings', 'rates'), s => { db.rates = s.data()?.rates || getRates(); onChange(); }, notifyReadError);
  f.onSnapshot(f.doc(store, 'settings', 'logConfig'), s => {
    if (s.exists()) db.logConfig = { mode: 'all', viewers: [], users: [], ...s.data() };
    onChange();
  }, () => {});

  if (!needAuth) {
    f.onSnapshot(f.collection(store, 'payments'), s => { db.payments = s.docs.map(d => ({ ...d.data(), id: d.id })); onChange(); }, () => {});
    f.onSnapshot(f.collection(store, 'invoices'), s => { db.invoices = s.docs.map(d => ({ ...d.data(), id: d.id })); onChange(); }, () => {});
    return;
  }

  let stops = [];
  a.onAuthStateChanged(auth, async user => {
    stops.forEach(fn => fn());
    stops = [];
    me = null;
    db.requests = [];
    try {
    if (user) {
      if (user.email?.toLowerCase() === String(C.ownerEmail || '').toLowerCase()) {
        me = { uid: user.uid, name: C.ownerName || 'المالك', owner: true, perms: {} };
        stops.push(watch('payments'), watch('invoices'), watch('requests'), watch('users'), watch('log'));
        stops.push(syncLogins());
        const r = f.doc(store, 'settings', 'rates');
        if (!(await f.getDoc(r)).exists()) await f.setDoc(r, { rates: getRates() });
      } else {
        const d = await f.getDoc(f.doc(store, 'users', user.uid));
        if (d.exists() && !d.data().disabled) {
          me = { ...d.data(), uid: user.uid };
          stops.push(watch('payments'), watch('invoices'), watchMyRequests(user.uid), watch('log'));
        } else {
          onError('الحساب ده مالوش صلاحية دخول.');
          await a.signOut(auth);
        }
      }
    }
    } catch (e) { onError('دخلت، بس مش قادر أوصل لقاعدة البيانات. راجع القواعد (Publish).', e); }
    onChange();
  });
}

const toEmail = u => u.includes('@') ? u.trim().toLowerCase() : u.trim().toLowerCase() + '@mizaniya.app';
const emailOf = u => u.email || toEmail(u.username);
/* المالك: يعمل سجل اسم دخول لأي حساب قديم مالوش سجل */
function syncLogins() {
  return fb.f.onSnapshot(fb.f.collection(store, 'users'), s => s.docs.forEach(async d => {
    const u = d.data(); if (!u.username) return;
    const ref = fb.f.doc(store, 'logins', u.username);
    try { if (!(await fb.f.getDoc(ref)).exists()) await fb.f.setDoc(ref, { uid: d.id, email: emailOf(u) }); } catch {}
  }), () => {});
}
export async function login(user, pass) {
  if (DEMO) {
    const clean = user.trim().toLowerCase();
    const u = db.users.find(x => x.username === clean);
    if (clean === 'owner') me = { uid: 'owner', name: C.ownerName || 'المالك', owner: true, perms: {} };
    else if (u && u.pass === pass && !u.disabled) me = { ...u, uid: u.id };
    else throw new Error('bad');
    sessionStorage.setItem(SKEY, JSON.stringify(me));
    onChange();
    return;
  }
  let email = toEmail(user);
  if (!user.includes('@')) {
    let d = null;
    try { d = await fb.f.getDoc(fb.f.doc(store, 'logins', user.trim().toLowerCase())); } catch {}
    if (d?.exists()) { if (d.data().off) throw new Error('bad'); email = d.data().email; }
  }
  await fb.a.signInWithEmailAndPassword(auth, email, pass);
}
export const validUsername = n => /^[a-z0-9._]{3,}$/.test(n);
/* تغيير اسم الدخول: المستخدم لنفسه، أو المالك لأي حد */
export async function changeUsername(u, newName) {
  newName = newName.trim().toLowerCase();
  if (!validUsername(newName)) throw new Error('اسم الدخول: حروف إنجليزي أو أرقام، 3 على الأقل.');
  if (newName === u.username) return;
  if (db.users.some(x => x.id !== u.id && x.username === newName)) throw new Error('الاسم ده مستخدم.');
  if (DEMO) { await save('users', { ...u, username: newName }); if (me.uid === u.id) { me.username = newName; sessionStorage.setItem(SKEY, JSON.stringify(me)); } return; }
  const f = fb.f, email = me.uid === u.id ? auth.currentUser.email : emailOf(u), batch = f.writeBatch(store);
  batch.set(f.doc(store, 'logins', newName), { uid: u.id, email });
  if (u.username) batch.set(f.doc(store, 'logins', u.username), { uid: u.id, email, off: true });
  batch.update(f.doc(store, 'users', u.id), { username: newName, email });
  try { await batch.commit(); } catch (e) { throw new Error(e.code === 'permission-denied' ? 'الاسم ده مستخدم أو مالكش صلاحية.' : e.message); }
  if (me.uid === u.id) me.username = newName;
}
/* المالك يعمل كلمة سر جديدة لأي حساب (عن طريق Apps Script) */
export async function setUserPassword(u, pass) {
  if (DEMO) return save('users', { ...u, pass });
  if (!C.uploadUrl) throw new Error('محتاج رابط Apps Script.');
  const res = await fetch(C.uploadUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: 'setPassword', idToken: await auth.currentUser.getIdToken(), uid: u.id, password: pass }) });
  const out = await res.json();
  if (!out.ok) throw new Error(out.error || 'ما اتغيرتش. تأكد إنك عملت Deploy لنسخة جديدة في Apps Script.');
}
export async function logout() {
  if (DEMO) { sessionStorage.removeItem(SKEY); me = null; onChange(); return; }
  await fb.a.signOut(auth);
}
export async function changePassword(pass, oldPass) {
  if (DEMO) {
    if (!me.owner) { const u = db.users.find(x => x.id === me.uid); if (u.pass !== oldPass) throw new Error('كلمة السر الحالية غلط.'); await save('users', { ...u, pass }); }
    return;
  }
  try { await fb.a.reauthenticateWithCredential(auth.currentUser, fb.a.EmailAuthProvider.credential(auth.currentUser.email, oldPass)); }
  catch { throw new Error('كلمة السر الحالية غلط.'); }
  await fb.a.updatePassword(auth.currentUser, pass);
}
export async function createUser({ name, job, username, pass, perms }) {
  username = username.trim().toLowerCase();
  if (!validUsername(username)) throw new Error('اسم الدخول: حروف إنجليزي أو أرقام، 3 على الأقل.');
  if (db.users.some(x => x.username === username)) throw new Error('الاسم ده مستخدم.');
  if (DEMO) return save('users', { id: uid('u'), name, job, username, pass, perms });
  const second = fb.app.initializeApp(C.firebase, uid('new'));
  try {
    const sa = fb.a.initializeAuth(second, { persistence: fb.a.inMemoryPersistence });
    const cred = await fb.a.createUserWithEmailAndPassword(sa, toEmail(username), pass);
    await save('users', { id: cred.user.uid, name, job, username, email: toEmail(username), perms, disabled: false });
    await fb.f.setDoc(fb.f.doc(store, 'logins', username), { uid: cred.user.uid, email: toEmail(username) });
  } finally {
    await fb.app.deleteApp(second);
  }
}

export async function save(col, obj) {
  const { id, ...data } = obj;
  if (DEMO) {
    const d = demoRead();
    if (col === 'logConfig') d.logConfig = data;
    else {
      d[col] = (d[col] || []).filter(x => x.id !== id);
      d[col].push(obj);
    }
    localStorage.setItem(DKEY, JSON.stringify(d));
    demoApply();
    onChange();
    return;
  }
  if (col === 'logConfig') {
    await fb.f.setDoc(fb.f.doc(store, 'settings', 'logConfig'), JSON.parse(JSON.stringify(data)));
    return;
  }
  await fb.f.setDoc(fb.f.doc(store, col, id), JSON.parse(JSON.stringify(data)));
}
export async function remove(col, id) {
  if (DEMO) {
    const d = demoRead();
    d[col] = (d[col] || []).filter(x => x.id !== id);
    localStorage.setItem(DKEY, JSON.stringify(d));
    demoApply();
    onChange();
    return;
  }
  await fb.f.deleteDoc(fb.f.doc(store, col, id));
}
export async function saveRates(rates) {
  if (DEMO) {
    const d = demoRead();
    d.rates = rates;
    localStorage.setItem(DKEY, JSON.stringify(d));
    demoApply();
    onChange();
    return;
  }
  await fb.f.setDoc(fb.f.doc(store, 'settings', 'rates'), { rates });
}
export const addLog = (action, target) => me
  ? save('log', { id: uid('log'), by: me.uid, byName: me.name, action, target, at: new Date().toISOString() })
  : Promise.resolve();

/* dest: { folder: [اسم العملية, اسم المستخلص], base: اسم الملف } */
export async function upload(file, dest = {}) {
  if (!C.uploadUrl || DEMO) throw new Error('رفع المرفقات محتاج إعداد Firebase و Apps Script الأول.');
  if (file.size > 10 * 1024 * 1024) throw new Error('الملف أكبر من 10 ميجا.');
  const base64 = await new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(r.result.split(',')[1]);
    r.onerror = no;
    r.readAsDataURL(file);
  });
  const res = await fetch(C.uploadUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ idToken: await auth.currentUser.getIdToken(), name: file.name, mime: file.type, folder: dest.folder, base: dest.base, base64 })
  });
  const out = await res.json();
  if (!out.url) throw new Error(out.error || 'فشل رفع الملف');
  return { url: out.url, name: out.name || file.name };
}

async function script(body) {
  const res = await fetch(C.uploadUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...body, idToken: await auth.currentUser.getIdToken() }) });
  return res.json();
}
/* هل Apps Script المنشور هو النسخة الجديدة؟ */
export async function scriptIsNew() {
  if (DEMO || !C.uploadUrl) return true;
  try { return (await script({ action: 'ping' })).v >= 3; } catch { return false; }
}
const fileId = url => String(url || '').match(/[-\w]{25,}/)?.[0];
/* مسح من الدرايف (بيروح سلة المهملات) */
export async function trashFile(url) {
  const id = fileId(url);
  if (DEMO || !C.uploadUrl || !id) return;
  try { const out = await script({ action: 'trash', id }); if (!out.ok) toast('الملف اتشال من الموقع بس ما اتمسحش من الدرايف.'); }
  catch { toast('الملف اتشال من الموقع بس ما اتمسحش من الدرايف.'); }
}
export async function renameFile(url, base) {
  const id = fileId(url);
  if (DEMO || !C.uploadUrl || !id) return null;
  try { const out = await script({ action: 'rename', id, base }); if (out.ok) return out.name; } catch {}
  toast('الاسم اتغير في الموقع بس ما اتغيرش في الدرايف.');
  return null;
}

/* رسالة صغيرة بدل alert */
export function toast(msg) {
  const host = document.querySelector('dialog[open]') || document.body;
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg; host.appendChild(t);
  setTimeout(() => t.remove(), 3500);
}
/* سؤال تأكيد بدل confirm */
export function confirmBox(msg, yes = 'تأكيد') {
  return new Promise(ok => {
    const d = document.createElement('dialog');
    d.className = 'confirm';
    d.innerHTML = `<div class="p-5 flex flex-col gap-4"><div class="font-semibold">${esc(msg)}</div><div class="flex gap-2"><button class="btn" value="1">${esc(yes)}</button>${yes === 'تمام' ? '' : '<button class="btn btn-o" value="">إلغاء</button>'}</div></div>`;
    d.addEventListener('click', ev => { const b = ev.target.closest('button'); if (b) d.close(b.value); });
    d.addEventListener('close', () => { d.remove(); ok(d.returnValue === '1'); });
    document.body.appendChild(d); d.showModal();
  });
}

/* ---------- الطباعة ---------- */
export function printSheet(title, html) {
  let area = $('#print-area');
  if (!area) { area = document.createElement('div'); area.id = 'print-area'; document.body.appendChild(area); }
  area.innerHTML = `<table class="sheet"><thead><tr><td class="gap"></td></tr></thead><tfoot><tr><td class="gap"></td></tr></tfoot><tbody><tr><td class="body">
    <div style="display:flex;justify-content:space-between;border-bottom:2px solid #893312;padding-bottom:8px;margin-bottom:12px">
      <div><div style="font-size:20px;font-weight:700">الميزانية</div><div style="font-size:15px">${esc(title)}</div></div><div>تاريخ الطباعة: ${today()}</div></div>${html}</td></tr></tbody></table>`;
  document.title = 'الميزانية';
  (document.fonts?.ready || Promise.resolve()).then(() => window.print());
}
const d_ = v => v ? esc(dmy(v)) : '—';
const who = b => Math.abs(b) < 0.01 ? '0.00' : fmtMoney(Math.abs(b)) + ' ' + (b > 0 ? 'لمصطفى' : 'لماجيك');
function statusOf(i) {
  const paid = Number(i.paid) || 0, left = Number(i.remaining) || 0;
  if (left <= 0.009) return '<span class="chip bg-success text-on-success">خالص</span>';
  if (paid > 0.009) return '<span class="chip bg-warning text-on-warning">اندفع جزء</span>';
  return '<span class="chip bg-low">ما اندفعش</span>';
}
/* قائمة شغل متجمعة بالعملية */
function workList(title, total, list) {
  const ops = [...new Set(list.map(i => i.opName))];
  const row = i => `<div class="acc-row"><div class="flex justify-between gap-3"><span>${esc(i.label)}</span><b class="num">${fmtMoney(i.amount)}</b></div>
    <div class="flex gap-2 flex-wrap items-center text-xs text-muted">${i.date ? `<span>خلص يوم ${d_(i.date)}</span>` : ''}${statusOf(i)}${(Number(i.paid) || 0) > 0.009 && i.remaining > 0.009 ? `<span>اندفع ${fmtMoney(i.paid)} — الباقي <b>${fmtMoney(i.remaining)}</b></span>` : ''}</div></div>`;
  return `<section class="acc-list"><h3><span>${title}</span><span class="num">${fmtMoney(total)}</span></h3>${ops.map(o => `<div class="acc-op">${esc(o)}</div>${list.filter(i => i.opName === o).map(row).join('')}`).join('') || '<div class="acc-row text-muted">مفيش.</div>'}</section>`;
}
const box = (label, value, cls = '') => `<div class="acc-box ${cls}"><span>${label}</span><b class="num">${value}</b></div>`;
/* كشف الحساب: أرقام كبيرة، وتحتها الشغل اللي خلص جنب اللي لسه، وبعدين الدفعات */
export function accountHtml(s, opening, opts = {}) {
  const period = opening !== undefined;
  const pending = (s.pending || []).filter(i => i.remaining > 0.009 || i.paid > 0.009);
  const amountOf = v => Math.abs(v) < 0.01 ? '0.00' : fmtMoney(Math.abs(v));
  const top = `<div class="acc-top">${box(period ? 'الشغل اللي خلص في المدة' : 'الشغل اللي خلص', fmtMoney(s.due))}${period ? box('رصيد قبل المدة', who(opening)) : box('الشغل اللي لسه مخلصش', fmtMoney(s.pendingTotal), 'wait')}
    ${box('اللي اندفع', fmtMoney(s.paid))}${box(balanceLabel(s.balance), amountOf(s.balance), 'main')}</div>`;
  const lists = period ? workList('الشغل اللي خلص', s.due, s.items)
    : `<div class="acc-cols">${workList('خلص', s.due, s.items)}${workList('لسه مخلصش', s.pendingTotal, pending)}</div>`;
  const pays = opts.payments === false ? '' : `<section class="acc-list mt-3"><h3><span>الدفعات</span><span class="num">${fmtMoney(s.paid)}</span></h3>${s.payments.map(p => `<div class="acc-row"><div class="flex justify-between gap-3"><span>${d_(p.date)} — ${esc(p.note || 'دفعة')}</span><b class="num">${fmtMoney(p.amount)}</b></div>${p.to ? `<div class="text-xs text-muted">راحت في: ${esc(p.to)}</div>` : ''}</div>`).join('') || '<div class="acc-row text-muted">مفيش دفعات.</div>'}</section>`;
  const rows = globalThis.ledger(s.items, s.payments, opening || 0);
  const moves = `<details class="acc-moves mt-3"><summary>حركة الحساب بالتاريخ (الرصيد بعد كل حركة)</summary>${table(['التاريخ', 'البيان', 'شغل خلص', 'اندفع', 'الرصيد'], rows.map(r => `<tr><td class="num">${d_(r.date)}</td><td>${esc(r.text)}</td><td class="num">${r.due ? fmtMoney(r.due) : '—'}</td><td class="num">${r.paid ? fmtMoney(r.paid) : '—'}</td><td class="num">${who(r.balance)}</td></tr>`), 'مفيش حركة.')}</details>`;
  return `<div class="acc">${top}${lists}${pays}${moves}</div>`;
}
/* الكشف المحفوظ بيتحسب من جديد كل مرة، عشان أي دفعة أو شغل يسمع فيه */
export const liveDoc = i => i?.type === 'statement' ? { ...i, ...globalThis.periodStatement(db, i.scope || 'all', i.from, i.to) } : i;
export function printStatement(scopeName, s) {
  printSheet('كشف حساب — ' + scopeName, accountHtml(s));
}
export function printInvoice(inv) {
  if (inv.type === 'statement') {
    const st = liveDoc(inv);
    return printSheet(st.no + (st.from || st.to ? ` — من ${st.from ? dmy(st.from) : 'البداية'} إلى ${st.to ? dmy(st.to) : 'النهارده'}` : ''),
      accountHtml({ items: st.items, payments: st.payments || [], pending: [], due: st.due, paid: st.paid, balance: st.balance }, st.opening || 0) + (st.notes ? `<p>${esc(st.notes)}</p>` : ''));
  }
  const dates = {};
  globalThis.statement(db, 'all').items.forEach(i => { dates[i.id] = i.date; });
  const no = String(inv.no).trim();
  printSheet(`${no.startsWith('فاتورة') ? no : 'فاتورة رقم ' + no}\u2003\u2003\u2003بتاريخ ${dmy(inv.date)}`,
    table(['م', 'العملية', 'البند', 'تاريخ الخلوص', 'المبلغ'], inv.items.map((i, n) => `<tr><td>${n + 1}</td><td>${esc(i.opName)}</td><td>${esc(i.label)}</td><td class="num">${d_(i.date || dates[i.id])}</td><td class="num">${fmtMoney(i.amount)}</td></tr>`)) +
    `<div style="margin-top:12px;font-size:15px;font-weight:700">الإجمالي: ${fmtMoney(inv.total)} ج.م</div>${inv.notes ? `<p style="margin-top:8px">${esc(inv.notes)}</p>` : ''}`);
}
export function head(title) {
  return `<div class="flex items-center justify-between gap-2 flex-wrap mb-4"><h1 class="font-head text-xl font-bold">${title}</h1></div>`;
}

/* على الموبايل الجدول بيتحول كروت: كل خانة محتاجة اسم عمودها */
function labelTables() {
  $$('table.tbl').forEach(t => {
    const heads = $$('thead th', t).map(h => h.textContent.trim());
    $$('tbody tr', t).forEach(r => [...r.children].forEach((td, i) => { if (!td.dataset.label) td.dataset.label = heads[i] || ''; }));
  });
}
new MutationObserver(labelTables).observe(document.body, { childList: true, subtree: true });
