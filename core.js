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
export const db = { front: {}, ops: [], extracts: [], payments: [], invoices: [], users: [], log: [], requests: [], logConfig: { mode: 'all', viewers: [], users: [] }, rates: getRates(), backupCount: {}, autoBackup: {} };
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
const CKEY = 'mizaniya_front_cache';
const demoRead = () => { try { return JSON.parse(localStorage.getItem(DKEY)) || {}; } catch { return {}; } };
function demoApply() {
  const d = demoRead();
  for (const k of ['ops', 'extracts', 'payments', 'invoices', 'users', 'log', 'requests']) db[k] = d[k] || [];
  db.logConfig = d.logConfig || { mode: 'all', viewers: [], users: [] };
  db.rates = d.rates || getRates();
  db.front = (d.settings || []).find(x => x.id === 'front') || {};
  db.backupCount = (d.settings || []).find(x => x.id === 'backupCount') || {};
  db.autoBackup = (d.settings || []).find(x => x.id === 'autoBackup') || {};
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
  /* الفرونت: اعرض آخر بيانات على الجهاز فوراً، والجديد يحل محلها لما يوصل */
  if (!needAuth) {
    try { const saved = JSON.parse(localStorage.getItem(CKEY)); if (saved?.ops) { Object.assign(db, saved); onChange(); } } catch {}
    const show = onChange;
    onChange = () => { show(); try { localStorage.setItem(CKEY, JSON.stringify({ ops: db.ops, extracts: db.extracts, payments: db.payments, invoices: db.invoices, rates: db.rates, front: db.front })); } catch {} };
  }
  globalThis.__step = 'تحميل Firebase';
  const V = 'https://www.gstatic.com/firebasejs/10.12.2/';
  let app, a, f;
  try { [app, a, f] = await Promise.all([import(V + 'firebase-app.js'), needAuth ? import(V + 'firebase-auth.js') : null, import(V + 'firebase-firestore.js')]); }
  catch (e) { return onError('مش قادر أحمل Firebase. راجع النت.', e); }
  fb = { app, a, f };
  const inst = app.initializeApp(C.firebase);
  /* من غير getAuth: بيحمّل إطار تسجيل دخول جوجل، وده بيعلّق سفاري على الأيفون */
  if (needAuth) auth = a.initializeAuth(inst, { persistence: [a.browserLocalPersistence, a.inMemoryPersistence] });
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  store = ios ? f.initializeFirestore(inst, { experimentalForceLongPolling: true }) : f.getFirestore(inst);
  globalThis.__step = needAuth ? 'التأكد من الدخول' : 'تحميل البيانات';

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
  f.onSnapshot(f.doc(store, 'settings', 'front'), s => { db.front = s.data() || {}; onChange(); }, () => {});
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
        for (const k of ['backupCount', 'autoBackup']) stops.push(f.onSnapshot(f.doc(store, 'settings', k), s => { db[k] = s.data() || {}; onChange(); }, () => {}));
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
  sheetSync(col);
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
  sheetSync(col);
}
/* أي إضافة أو تعديل أو حذف: حدّث الشيت وفولدرات الدرايف على طول (مرة واحدة لو ورا بعض) */
let syncTimer = 0;
function sheetSync(col) {
  if (!['ops', 'extracts', 'payments', 'rates'].includes(col) || !C.uploadUrl) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => driveAction('sync'), 2000);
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
  sheetSync('rates');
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
    body: JSON.stringify({ idToken: await auth.currentUser.getIdToken(), name: file.name, mime: file.type, folder: dest.folder, base: dest.base, key: dest.key, was: dest.was, base64 })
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
  try { return (await script({ action: 'ping' })).v >= 9; } catch { return false; }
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

/* ينقل الملف لفولدره بالاسم المطلوب */
export async function placeFile(url, folder, base, key) {
  const id = fileId(url);
  if (DEMO || !C.uploadUrl || !id) return null;
  try { const out = await script({ action: 'place', id, folder, base, key }); if (out.ok) return out.name; } catch {}
  toast('الملف اترفع بس ما اتسماش أو ما اتنقلش في الدرايف.');
  return null;
}
export async function folderAction(action, name, to, key) {
  if (DEMO || !C.uploadUrl) return;
  try { if ((await script({ action, name, to, key })).ok) return; } catch {}
  toast('فولدر الدرايف ما اتحدثش.');
}

/* نسخة على الدرايف دلوقتي، ورجوع ملفات نسخة من المهملات */
export async function driveAction(action, extra = {}) {
  if (DEMO || !C.uploadUrl) return null;
  try { return await script({ ...extra, action }); } catch { return null; }
}
/* ضغطة على الرقم تنسخه */
document.addEventListener('click', ev => {
  const c = ev.target.closest('[data-tapcopy]');
  if (!c) return;
  ev.preventDefault(); ev.stopPropagation();
  navigator.clipboard?.writeText(c.dataset.tapcopy).then(() => toast('اتنسخ: ' + c.dataset.tapcopy), () => toast('ما اتنسخش.'));
}, true);
export const opNumbers = op => {
  const list = [['الرقم التأميني', op.insNo], ['رقم العمالة', op.laborNo]].filter(([, v]) => v);
  return list.length ? `<div class="flex flex-wrap gap-2 mt-1">${list.map(([t, v]) => `<span class="tap-copy" data-tapcopy="${esc(v)}" title="اضغط للنسخ">${t}: <b class="num">${esc(v)}</b></span>`).join('')}</div>` : '';
};

/* شكل العرض: كل واحد بيختار على جهازه */
export const viewMode = () => { try { return localStorage.getItem('mizaniya_view') || 'normal'; } catch { return 'normal'; } };
export const setViewMode = v => { try { localStorage.setItem('mizaniya_view', v); } catch {} };
export const viewPicker = () => `<label class="flex items-center gap-2 mb-3 text-sm">الشكل <select id="view-mode" class="ctl !pl-8"><option value="normal">العادي</option><option value="advanced" ${viewMode() === 'advanced' ? 'selected' : ''}>المتقدم</option></select></label>`;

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
  if (i.zero) return '<span class="chip bg-low">بدون مبلغ</span>';
  if (left <= 0.009) return '<span class="chip bg-success text-on-success">خالص</span>';
  if (paid > 0.009) return `<span class="chip bg-warning text-on-warning">اندفع جزء</span><div class="part-note">اندفع ${fmtMoney(paid)} من ${fmtMoney(i.amount)} — باقي ${fmtMoney(left)}</div>`;
  return '<span class="chip bg-low">ما اندفعش</span>';
}
const box = (label, value, cls = '') => `<div class="acc-box ${cls}"><span>${label}</span><b class="num">${value}</b></div>`;
const title2 = t => `<h3 class="st-title">${t}</h3>`;
/* ---------- جدول: ترتيب وعدد صفوف ---------- */
const tables = new Map(), openSecs = new Set();
const PAGE_SIZES = [10, 20, 50, 100, 500];
function tableInner(id) {
  const t = tables.get(id), st = t.state;
  let rows = t.rows;
  const col = t.cols.find(c => c.label === st.sort);
  if (col) rows = [...rows].sort((a, b) => { const x = col.sort(a), y = col.sort(b); return typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'ar', { numeric: true }); });
  const pages = Math.max(1, Math.ceil(rows.length / st.size));
  st.page = Math.min(st.page, pages - 1);
  const shown = rows.slice(st.page * st.size, (st.page + 1) * st.size);
  const sorts = t.cols.filter(c => c.sort).map(c => `<button type="button" class="sort-btn ${st.sort === c.label ? 'on' : ''}" data-sort="${c.label}">${c.label}${st.sort === c.label ? ' ↑' : ''}</button>`).join('');
  const custom = st.custom || !PAGE_SIZES.includes(st.size);
  return `<div class="dt-bar"><span>رتّب:</span>${sorts}<span class="dt-size">اعرض <select class="ctl" data-size>${PAGE_SIZES.map(n => `<option ${!custom && n === st.size ? 'selected' : ''}>${n}</option>`).join('')}<option value="custom" ${custom ? 'selected' : ''}>عدد تاني</option></select>${custom ? `<input class="ctl dt-num" type="number" min="1" value="${st.size}" data-size-num>` : ''}</span></div>
    ${table(t.cols.map(c => c.label), shown.map(r => `<tr>${t.cols.map(c => `<td class="${c.cls || ''}">${c.html(r)}</td>`).join('')}</tr>`), t.none)}
    ${pages > 1 ? `<div class="dt-bar"><button type="button" class="sort-btn" data-page="-1" ${st.page ? '' : 'disabled'}>السابق</button><span>صفحة ${st.page + 1} من ${pages} (${rows.length} صف)</span><button type="button" class="sort-btn" data-page="1" ${st.page < pages - 1 ? '' : 'disabled'}>التالي</button></div>` : ''}`;
}
export function dataTable(id, cols, rows, none = 'مفيش.') {
  const state = tables.get(id)?.state || { sort: '', size: 10, page: 0, custom: false };
  tables.set(id, { cols, rows, none, state });
  return `<div class="dt" data-dt="${id}">${tableInner(id)}</div>`;
}
const redraw = box => { box.innerHTML = tableInner(box.dataset.dt); };
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-sort],[data-page]'), box = b?.closest('[data-dt]');
  if (!box) return;
  const st = tables.get(box.dataset.dt).state;
  if (b.dataset.sort) { st.sort = st.sort === b.dataset.sort ? '' : b.dataset.sort; st.page = 0; }
  else st.page = Math.max(0, st.page + Number(b.dataset.page));
  redraw(box);
});
document.addEventListener('change', ev => {
  const el = ev.target, box = el.closest?.('[data-dt]');
  if (!box || !el.matches('[data-size],[data-size-num]')) return;
  const st = tables.get(box.dataset.dt).state;
  if (el.matches('[data-size]')) { st.custom = el.value === 'custom'; if (!st.custom) st.size = Number(el.value); }
  else st.size = Math.max(1, Math.floor(Number(el.value)) || 10);
  st.page = 0; redraw(box);
});
document.addEventListener('toggle', ev => { const k = ev.target.dataset?.sec; if (k) openSecs[ev.target.open ? 'add' : 'delete'](k); }, true);
/* قسم بسهم */
export const section = (key, title, total, body) => `<details class="sec" data-sec="${key}" ${openSecs.has(key) ? 'open' : ''}><summary><span>${title}</span><span class="num">${total}</span></summary><div class="sec-body">${body}</div></details>`;
export const SECTIONS = [['done', 'الشغل اللي خلص'], ['pending', 'الشغل اللي لسه مخلصش'], ['payments', 'الدفعات'], ['moves', 'حركة الحساب'], ['invoices', 'الفواتير'], ['statements', 'كشوف الحساب']];
export const showSec = (vis, k) => !vis || vis[k] !== false;

/* كشف الحساب: أرقام كبيرة، وبعدها كل قسم بسهم. opts: print, vis (أقسام ظاهرة), extra (أقسام زيادة) */
export function accountHtml(s, opening, opts = {}) {
  const period = opening !== undefined, vis = opts.vis, print = !!opts.print;
  const pending = (s.pending || []).filter(i => i.remaining > 0.009 || i.paid > 0.009 || i.zero);
  const amountOf = v => Math.abs(v) < 0.01 ? '0.00' : fmtMoney(Math.abs(v));
  const top = `<div class="acc-top">${showSec(vis, 'done') ? box(period ? 'الشغل اللي خلص في المدة' : 'الشغل اللي خلص', fmtMoney(s.due)) : ''}${period ? box('رصيد قبل المدة', who(opening)) : showSec(vis, 'pending') ? box('الشغل اللي لسه مخلصش', fmtMoney(s.pendingTotal), 'wait') : ''}
    ${showSec(vis, 'payments') ? box('اللي اندفع', fmtMoney(s.paid)) : ''}${box(balanceLabel(s.balance), amountOf(s.balance), 'main')}</div>`;
  const money_ = k => ({ label: k[0], cls: 'num', html: r => fmtMoney(r[k[1]]), sort: r => Number(r[k[1]]) || 0 });
  const work = date => [{ label: 'العقد', html: r => `<b>${esc(r.opName)}</b>`, sort: r => r.opName }, { label: 'المستخلص', html: r => { const why = opts.front ? r.whyFront : r.why; return esc(r.label) + (why ? `<div class="part-note">${esc(why)}</div>` : ''); }, sort: r => r.label },
    ...(date ? [{ label: 'التاريخ', cls: 'num', html: r => d_(r.date), sort: r => r.date || '' }] : []),
    money_(['المبلغ', 'amount']), money_(['اندفع', 'paid']), money_(['الباقي', 'remaining']), { label: 'الحالة', html: statusOf }];
  const dateCol = { label: 'التاريخ', cls: 'num', html: r => d_(r.date), sort: r => r.date || '' };
  const defs = [];
  defs.push(['done', 'الشغل اللي خلص', fmtMoney(s.due), work(true), s.items]);
  if (!period) defs.push(['pending', 'الشغل اللي لسه مخلصش', fmtMoney(s.pendingTotal), [...work(false), ...(opts.follow && !print ? [{ label: 'إجراء', html: opts.follow }] : [])], pending]);
  if (opts.payments !== false) defs.push(['payments', 'الدفعات', fmtMoney(s.paid), [dateCol, money_(['المبلغ', 'amount']), { label: 'ملاحظة', html: p => esc(p.note || 'دفعة') }, { label: 'راحت في', html: p => esc(p.to || '—') }], s.payments]);
  if (!print) defs.push(['moves', 'حركة الحساب', '', [dateCol, { label: 'البيان', html: r => esc(r.text), sort: r => r.text },
    { label: 'شغل خلص', cls: 'num', html: r => r.order ? '—' : fmtMoney(r.due), sort: r => r.due }, { label: 'اندفع', cls: 'num', html: r => r.paid ? fmtMoney(r.paid) : '—', sort: r => r.paid },
    { label: 'الرصيد', cls: 'num', html: r => who(r.balance) }], globalThis.ledger(s.items, s.payments, opening || 0)]);
  const body = defs.filter(d => showSec(vis, d[0])).map(([key, title, total, cols, rows]) => print
    ? title2(`${title} — ${total}`) + table(cols.map(c => c.label), rows.map(r => `<tr>${cols.map(c => `<td class="${c.cls || ''}">${c.html(r)}</td>`).join('')}</tr>`), 'مفيش.')
    : section(key, title, total, dataTable(key, cols, rows))).join('');
  return `<div class="acc">${top}${body}${opts.extra || ''}</div>`;
}
/* الكشف المحفوظ بيتحسب من جديد كل مرة، عشان أي دفعة أو شغل يسمع فيه */
export const liveDoc = i => i?.type === 'statement' ? { ...i, ...globalThis.periodStatement(db, i.scope || 'all', i.from, i.to) } : i;
export function printStatement(scopeName, s, vis, front) {
  printSheet('كشف حساب — ' + scopeName, accountHtml(s, undefined, { print: true, vis, front }));
}
/* كل بند في الفاتورة اتحاسب عليه ولا لأ */
export function invoiceAccount(lines) {
  const s = globalThis.statement(db, 'all'), left = {}, paid = {};
  s.items.forEach(i => { left[i.id] = i.remaining; paid[i.id] = i.paid; });
  const info = {};
  [...s.pending, ...s.items].forEach(i => { info[i.id] = i; });
  const rows = lines.map(x => {
    const amount = Number(x.amount) || 0, got = left[x.id] <= 0.009 ? amount : Math.min(paid[x.id] || 0, amount), rest = Math.max(0, Math.round((amount - got) * 100) / 100);
    const text = amount <= 0.009 ? 'بدون مبلغ' : rest <= 0.009 ? 'اتحاسب عليه' : got > 0.009 ? `اندفع ${fmtMoney(got)} — باقي ${fmtMoney(rest)}` : 'لسه ما اتحاسبش';
    return { got, rest, text, why: info[x.id]?.why || '', whyFront: info[x.id]?.whyFront || '' };
  });
  const sum = k => Math.round(rows.reduce((t, r) => t + r[k], 0) * 100) / 100;
  return { rows, got: sum('got'), rest: sum('rest') };
}
export function printInvoice(inv, front) {
  if (inv.type === 'statement') {
    const st = liveDoc(inv);
    return printSheet(st.no + (st.from || st.to ? ` — من ${st.from ? dmy(st.from) : 'البداية'} إلى ${st.to ? dmy(st.to) : 'النهارده'}` : ''),
      accountHtml({ items: st.items, payments: st.payments || [], pending: [], due: st.due, paid: st.paid, balance: st.balance }, st.opening || 0, { print: true, front }) + (st.notes ? `<p>${esc(st.notes)}</p>` : ''));
  }
  const dates = {};
  globalThis.statement(db, 'all').items.forEach(i => { dates[i.id] = i.date; });
  const no = String(inv.no).trim(), acc = invoiceAccount(inv.items);
  printSheet(`${no.startsWith('فاتورة') ? no : 'فاتورة رقم ' + no}\u2003\u2003\u2003بتاريخ ${dmy(inv.date)}`,
    table(['م', 'العملية', 'البند', 'تاريخ الانتهاء', 'المبلغ', 'الحساب'], inv.items.map((i, n) => `<tr><td>${n + 1}</td><td>${esc(i.opName)}</td><td>${esc(String(i.label).replace(/ \(باكدج\)/g, ''))}${acc.rows[n].whyFront ? `<div class="part-note">${esc(acc.rows[n].whyFront)}</div>` : ''}</td><td class="num">${d_(i.date || dates[i.id])}</td><td class="num">${fmtMoney(i.amount)}</td><td>${acc.rows[n].text}</td></tr>`)) +
    `<div style="margin-top:12px;font-size:15px;font-weight:700">الإجمالي: ${fmtMoney(inv.total)} ج.م — اتحاسب منه: ${fmtMoney(acc.got)} — الباقي: ${fmtMoney(acc.rest)}</div>${inv.notes ? `<p style="margin-top:8px">${esc(inv.notes)}</p>` : ''}`);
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
