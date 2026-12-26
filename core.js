const C = window.APP_CONFIG || { firebase: {}, ownerEmail: '', ownerName: 'المالك', uploadUrl: '' };
export const DEMO = !(C.firebase && C.firebase.apiKey);
export const UPLOAD_URL = C.uploadUrl || '';
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const uid = p => p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const today = () => new Date().toLocaleDateString('en-CA');
export const dmy = v => {
  if (!v) return '—';
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v);
};
export const chip = st => `<span class="chip bg-${st.tone} text-on-${st.tone}">${esc(st.text)}</span>`;
export const empty = t => `<div class="card text-center text-muted">${t}</div>`;
export const stat = (label, value, cls = '') => `<div class="card"><div class="text-xs text-muted">${label}</div><div class="num text-xl font-bold ${cls}">${money(value)} <span class="text-sm">ج.م</span></div></div>`;
export const table = (heads, rows, none = 'لا يوجد بيانات بعد.') => `<div class="overflow-x-auto"><table class="tbl"><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.join('') : `<tr><td colspan="${heads.length}" class="text-center text-muted">${none}</td></tr>`}</tbody></table></div>`;
export const driveUrl = a => /^https:\/\//.test(a?.url || '') ? a.url : '#';
export const ATTACH = { extract: 'المستخلص', ins: 'مخالصة التأمينات', insurance: 'مخالصة التأمينات', labor: 'مخالصة العمالة', doc: 'مستند الملف' };
export const attachLinks = e => {
  const atts = (e?.attachments || []).map(a => `<a class="btn btn-o" target="_blank" rel="noopener" href="${esc(driveUrl(a))}">📎 ${ATTACH[a.kind] || 'مرفق'}: ${esc(a.name)}</a>`);
  const docs = (e?.docFiles || []).map(a => `<a class="btn btn-o" target="_blank" rel="noopener" href="${esc(driveUrl(a))}">📄 ${esc(a.title || a.name)}</a>`);
  return [...atts, ...docs].join(' ');
};

/* ---------- البيانات ---------- */
const defaultRates = () => (typeof DEFAULT_RATES !== 'undefined' ? DEFAULT_RATES : { vat: 14, ins: 18.25, labor: 3, laborAdd: 55, round: 5 });
export const db = { ops: [], extracts: [], payments: [], invoices: [], requests: [], users: [], log: [], rates: defaultRates(), logConfig: { mode: 'all', viewers: [], users: [] } };
export let me = null;
export const can = k => !!me && (me.owner || !!me.perms?.[k]);
export const canOp = id => !!me && (me.owner || !me.perms?.ops?.length || me.perms.ops.includes(id));

let fb, auth, store, onChange = () => {}, onError = m => alert(m);
const DKEY = 'mizaniya_demo_v1';
const demoRead = () => { try { return JSON.parse(localStorage.getItem(DKEY)) || {}; } catch { return {}; } };
function demoApply() {
  const d = demoRead();
  for (const k of ['ops','extracts','payments','invoices','requests','users','log']) db[k] = d[k] || [];
  db.rates = d.rates || defaultRates();
  db.logConfig = d.logConfig || { mode: 'all', viewers: [], users: [] };
}

export async function init({ change, needAuth }) {
  onChange = () => { db.log.sort((a, b) => (b.at || '').localeCompare(a.at || '')); change(); };
  if (DEMO) {
    demoApply();
    try { me = JSON.parse(sessionStorage.getItem(DKEY)); } catch { me = null; }
    if (me && !me.owner) me = db.users.find(u => u.id === me.uid) ? { ...db.users.find(u => u.id === me.uid), uid: me.uid } : null;
    addEventListener('storage', () => { demoApply(); onChange(); });
    onChange(); return;
  }
  const V = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const [app, a, f] = await Promise.all([import(V + 'firebase-app.js'), import(V + 'firebase-auth.js'), import(V + 'firebase-firestore.js')]);
  fb = { app, a, f }; const inst = app.initializeApp(C.firebase);
  auth = a.getAuth(inst); store = f.getFirestore(inst);
  const watch = col => f.onSnapshot(f.collection(store, col),
    s => { db[col] = s.docs.map(d => ({ ...d.data(), id: d.id })); onChange(); },
    () => onError('مش قادر أقرأ البيانات من Firebase. راجع القواعد (firestore.rules).'));
  ['ops','extracts','payments','invoices'].forEach(watch);
  f.onSnapshot(f.doc(store, 'settings', 'rates'), s => { db.rates = s.data()?.rates || defaultRates(); onChange(); });
  f.onSnapshot(f.doc(store, 'settings', 'logConfig'), s => { if (s.exists()) { db.logConfig = s.data(); onChange(); } });
  if (!needAuth) return;
  let stops = [];
  a.onAuthStateChanged(auth, async user => {
    stops.forEach(s => s()); stops = []; me = null;
    if (user) {
      if ((user.email || '').toLowerCase() === (C.ownerEmail || '').toLowerCase()) {
        me = { uid: user.uid, name: C.ownerName, owner: true, perms: {} };
        stops.push(watch('users'), watch('log'), watch('requests'));
        const r = f.doc(store, 'settings', 'rates');
        if (!(await f.getDoc(r)).exists()) await f.setDoc(r, { rates: defaultRates() });
      } else {
        const d = await f.getDoc(f.doc(store, 'users', user.uid));
        if (d.exists() && !d.data().disabled) {
          me = { ...d.data(), uid: user.uid };
          stops.push(watch('log'), watch('requests'));
        } else { onError('الحساب ده مالوش صلاحية دخول.'); await a.signOut(auth); }
      }
    }
    onChange();
  });
}

const toEmail = u => u.includes('@') ? u.toLowerCase() : u.trim().toLowerCase() + '@mizaniya.app';
export async function login(user, pass) {
  if (DEMO) {
    const u = db.users.find(x => x.username === user.trim().toLowerCase());
    if (user === 'owner') me = { uid: 'owner', name: C.ownerName, owner: true, perms: {} };
    else if (u && u.pass === pass && !u.disabled) me = { ...u, uid: u.id };
    else throw new Error('bad');
    sessionStorage.setItem(DKEY, JSON.stringify(me)); onChange(); return;
  }
  await fb.a.signInWithEmailAndPassword(auth, toEmail(user), pass);
}
export async function logout() {
  if (DEMO) { sessionStorage.removeItem(DKEY); me = null; onChange(); return; }
  await fb.a.signOut(auth);
}
export async function changePassword(pass) {
  if (!DEMO) await fb.a.updatePassword(auth.currentUser, pass);
}
export async function createUser({ name, job, username, pass, perms }) {
  username = username.trim().toLowerCase();
  if (DEMO) return save('users', { id: uid('u'), name, job, username, pass, perms });
  const second = fb.app.initializeApp(C.firebase, uid('new'));
  try {
    const sa = fb.a.initializeAuth(second, { persistence: fb.a.inMemoryPersistence });
    const cred = await fb.a.createUserWithEmailAndPassword(sa, toEmail(username), pass);
    await save('users', { id: cred.user.uid, name, job, username, perms });
  } finally { await fb.app.deleteApp(second); }
}

export async function save(col, obj) {
  const { id, ...data } = obj;
  if (DEMO) {
    if (col === 'settings' && id === 'logConfig') {
      const d = demoRead(); d.logConfig = data; localStorage.setItem(DKEY, JSON.stringify(d)); demoApply(); onChange(); return;
    }
    const d = demoRead(); d[col] = (d[col] || []).filter(x => x.id !== id); d[col].push(obj);
    localStorage.setItem(DKEY, JSON.stringify(d)); demoApply(); onChange(); return;
  }
  if (col === 'settings') {
    await fb.f.setDoc(fb.f.doc(store, 'settings', id), JSON.parse(JSON.stringify(data)));
    return;
  }
  await fb.f.setDoc(fb.f.doc(store, col, id), JSON.parse(JSON.stringify(data)));
}
export async function remove(col, id) {
  if (DEMO) { const d = demoRead(); d[col] = (d[col] || []).filter(x => x.id !== id); localStorage.setItem(DKEY, JSON.stringify(d)); demoApply(); onChange(); return; }
  await fb.f.deleteDoc(fb.f.doc(store, col, id));
}
export async function saveRates(rates) {
  if (DEMO) { const d = demoRead(); d.rates = rates; localStorage.setItem(DKEY, JSON.stringify(d)); demoApply(); onChange(); return; }
  await fb.f.setDoc(fb.f.doc(store, 'settings', 'rates'), { rates });
}
export const addLog = (action, target) => save('log', { id: uid('log'), by: me.uid, byName: me.name, action, target, at: new Date().toISOString() });

export async function upload(file) {
  if (!UPLOAD_URL || DEMO) throw new Error('رفع المرفقات محتاج إعداد Firebase و Apps Script الأول (README).');
  if (file.size > 10 * 1024 * 1024) throw new Error('الملف أكبر من 10 ميجا.');
  const base64 = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(file); });
  const res = await fetch(UPLOAD_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ idToken: await auth.currentUser.getIdToken(), name: file.name, mime: file.type, base64 }) });
  const out = await res.json();
  if (!out.url) throw new Error(out.error || 'فشل رفع الملف');
  return out.url;
}

export async function fetchFileBase64(fileId) {
  if (!UPLOAD_URL || !fileId || DEMO) return null;
  const idToken = auth?.currentUser ? await auth.currentUser.getIdToken() : '';
  const url = `${UPLOAD_URL}?action=fileBase64&id=${encodeURIComponent(fileId)}&idToken=${encodeURIComponent(idToken)}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  return res.json();
}

export function printSheet(title, html) {
  let area = $('#print-area');
  if (!area) { area = document.createElement('div'); area.id = 'print-area'; document.body.appendChild(area); }
  area.innerHTML = `<table class="sheet"><thead><tr><td class="gap"></td></tr></thead><tfoot><tr><td class="gap"></td></tr></tfoot><tbody><tr><td class="body">
    <div style="display:flex;justify-content:space-between;border-bottom:2px solid #893312;padding-bottom:8px;margin-bottom:12px">
      <div><div style="font-size:20px;font-weight:700">الميزانية</div><div style="font-size:15px">${esc(title)}</div></div><div>تاريخ الطباعة: ${esc(dmy(today()))}</div></div>${html}</td></tr></tbody></table>`;
  document.title = 'الميزانية';
  (document.fonts?.ready || Promise.resolve()).then(() => window.print());
}
export function printStatement(scope, scopeName) {
  const s = statement(db, scope);
  printSheet('كشف حساب — ' + scopeName,
    table(['العملية', 'البند', 'المستحق'], s.items.map(i => `<tr><td>${esc(i.opName)}</td><td>${esc(i.label)}</td><td class="num">${money(i.amount)}</td></tr>`)) +
    '<h3 style="margin:14px 0 6px;font-weight:700">الدفعات</h3>' +
    table(['التاريخ', 'ملاحظة', 'المبلغ'], s.payments.map(p => `<tr><td>${esc(dmy(p.date))}</td><td>${esc(p.note)}</td><td class="num">${money(p.amount)}</td></tr>`)) +
    `<div style="margin-top:14px;font-size:14px;font-weight:700">إجمالي المستحق: ${money(s.due)} — المدفوع: ${money(s.paid)} — ${s.balance >= 0 ? 'الباقي' : 'مدفوع بالزيادة'}: ${money(Math.abs(s.balance))} ج.م</div>`);
}
export function printInvoice(inv) {
  printSheet('فاتورة ' + inv.no + ' — ' + dmy(inv.date),
    table(['م', 'العملية', 'البند', 'المبلغ'], inv.items.map((i, n) => `<tr><td>${n + 1}</td><td>${esc(i.opName)}</td><td>${esc(i.label)}</td><td class="num">${money(i.amount)}</td></tr>`)) +
    `<div style="margin-top:12px;font-size:15px;font-weight:700">الإجمالي: ${money(inv.total)} ج.م</div>${inv.notes ? `<p style="margin-top:8px">${esc(inv.notes)}</p>` : ''}`);
}
export function head(title) {
  return `<div class="flex items-center justify-between gap-2 flex-wrap mb-4"><h1 class="font-head text-xl font-bold">${title}</h1></div>`;
}
