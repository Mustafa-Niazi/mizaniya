import { init, db, DEMO, me, can, canOp, $, $$, esc, uid, today, dmy, chip, empty, stat, table, head, attachLinks, ATTACH, save, remove, saveRates, addLog, login, logout, changePassword, createUser, upload, changeUsername, setUserPassword, printInvoice, printStatement, toast, confirmBox, balanceLabel, driveUrl, trashFile, renameFile, scriptIsNew, accountHtml, liveDoc, placeFile, folderAction, section, dataTable, SECTIONS, showSec, invoiceAccount, opNumbers, driveAction, viewMode, setViewMode, viewPicker } from './core.js';
import { makeZip, readZip } from './zip.js';

const view = $('#view'), dlg = $('#dlg');
let tab = 'ops', opId = null, scope = 'all';
let logMode = 'all', logA = '', logB = '', showHidden = false;

const g = () => globalThis;
const fileStepsList = () => g().FILE_STEPS || [['docs', 'الورق معايا'], ['ins', 'اتقدم في التأمينات'], ['labor', 'اتقدم في العمالة'], ['opened', 'الملف اتفتح']];
const insStepsList = () => g().INS_STEPS || ['في الجهاز', 'خلص ومع المهندسة', 'معايا', 'اتقدم في التأمينات', 'اتحسب والدفع بان', 'خلص في التأمينات'];
const labStepsList = () => g().LAB_STEPS || ['اتقدم في العمالة غير المنتظمة', 'اتحسب والدفع بان', 'خلص في العمالة'];
const safeNum = v => (typeof g().num === 'function' ? g().num(v) : (parseFloat(v) || 0));
const safeExtLabel = e => (typeof g().extLabel === 'function' ? g().extLabel(e) : `${e?.num || ''} — ${e?.type || 'جاري'}`);
const safeIsArchived = (op, extracts) => (typeof g().isArchived === 'function' ? g().isArchived(op, extracts) : !!op?.archived);
const safeEstimates = (ext, op, rates) => (typeof g().estimates === 'function' ? g().estimates(ext, op, rates) : { excl: 0, incl: 0, ins: 0, labor: 0 });
const safeExtractStatus = e => (typeof g().extractStatus === 'function' ? g().extractStatus(e) : { text: '—', tone: 'info' });
const safeStatement = (d, s) => (typeof g().statement === 'function' ? g().statement(d, s) : { items: [], payments: [], due: 0, paid: 0, pending: [], pendingTotal: 0, allocated: 0, bulkAllocated: 0, unallocated: 0, balance: 0 });
const safeMoney = v => (typeof g().money === 'function' ? g().money(v) : Number(v || 0).toFixed(2));

const canViewLog = () => {
  if (!me) return false;
  if (me.owner) return true;
  const lc = db.logConfig || {};
  return Array.isArray(lc.viewers) && lc.viewers.includes(me.uid);
};
const pendingCount = () => (db.requests || []).filter(r => r.status === 'pending').length;
const myRequests = () => (db.requests || []).filter(r => r.by === me?.uid).sort((a, b) => (b.at || '').localeCompare(a.at || ''));

const TABS = () => [
  ['ops', 'العمليات والمستخلصات'],
  ['acc', 'كشف الحساب والفواتير'],
  ...(me?.owner || me?.perms?.viewArchive ? [['arch', 'أرشيف العمليات']] : []),
  ...(me?.owner || me?.perms?.viewIns ? [['ins', 'كشف التأمينات']] : []),
  ...(canViewLog() ? [['log', 'سجل النشاط']] : []),
  ...(me?.owner
    ? [['approvals', `طلبات الاعتماد (${pendingCount()})`], ['users', 'المستخدمين والصلاحيات'], ['backup', 'نسخ احتياطي']]
    : [['my-reqs', `طلباتي (${myRequests().filter(r => r.status === 'pending').length})`]])
];
const btn = (act, text, id = '', cls = 'btn-o') => `<button type="button" class="btn ${cls}" data-act="${act}" data-id="${esc(id)}">${text}</button>`;
const opById = id => db.ops.find(o => o.id === id);
const r2 = v => Math.round((safeNum(v) + Number.EPSILON) * 100) / 100;
const copyBtn = val => val ? `<button type="button" class="btn btn-o !py-0.5 !px-2 text-xs" data-copy="${esc(val)}">نسخ</button>` : '';

/* ---------- نافذة الإدخال ---------- */
const F = (name, label, value = '', type = 'text', extra = '') => `<label class="fld">${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const S = (name, label, options, value) => `<label class="fld">${label}<select name="${name}" class="!pl-8">${options.map(([v, t]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
const K = (name, label, on) => `<label class="flex items-center gap-2"><input type="checkbox" name="${name}" ${on ? 'checked' : ''}> ${label}</label>`;
function form(title, body, onSave, onOpen) {
  dlg.innerHTML = `<form class="p-5 flex flex-col gap-3 max-w-4xl"><h2 class="font-head text-lg font-semibold">${title}</h2>${body}<div class="dlg-actions"><div class="err text-error"></div><div class="flex gap-2"><button class="btn">حفظ</button><button type="button" class="btn btn-o" data-close>إلغاء</button></div></div></form>`;
  const f = $('form', dlg);
  $('[data-close]', f).onclick = () => dlg.close();
  f.addEventListener('click', ev => {
    const c = ev.target.closest('[data-copy]');
    if (!c) return;
    navigator.clipboard?.writeText(c.dataset.copy);
    c.textContent = 'تم النسخ';
    setTimeout(() => { c.textContent = 'نسخ'; }, 1200);
  });
  f.onsubmit = async ev => {
    ev.preventDefault(); const b = $('button', f); b.disabled = true; $('.err', f).textContent = '';
    try { const msg = await onSave(new FormData(f), f); if (msg) $('.err', f).textContent = msg; else { f.dataset.saved = '1'; dlg.close(); } }
    catch (e) { $('.err', f).textContent = e.code === 'permission-denied' ? 'مالكش صلاحية للعملية دي.' : (e.message || 'حصل خطأ'); }
    b.disabled = false;
  };
  onOpen?.(f);
  dlg.showModal();
}
const grid = html => `<div class="grid sm:grid-cols-3 gap-2.5">${html}</div>`;

async function submitApproval(type, targetCol, targetId, payload, summary, old, base) {
  /* تعديل طلب قديم بيتسجل في نفس الطلب. لو كان متوافق عليه يبقا "تعديل" */
  const revision = !!old && (old.revision || old.status === 'approved');
  const rec = old
    ? { ...old, payload, targetId: revision ? old.targetId : targetId, summary: (revision ? 'تعديل: ' : '') + summary, status: 'pending', revision, hidden: false, byName: me.name, editedAt: new Date().toISOString() }
    : { id: uid('req'), type, targetCol, targetId, payload, summary, status: 'pending', by: me.uid, byName: me.name, at: new Date().toISOString() };
  if (base) rec.base = base;
  await save('requests', rec);
  await addLog('طلب اعتماد', `${summary} (${me.name})`);
  toast('اتبعت طلب للمالك. هتلاقي حالته في «طلباتي».');
}

/* أتعابي (للمالك بس). كل مستخلص بيسأل: زي العقد، ولا منفصلين، ولا زيادة */
function feeFields(e, op) {
  const p = g().feeParts(e, op), c = p.choice === 'extra' && p.extra < 0 ? 'discount' : p.choice, combined = op?.pricingMode === 'combined';
  const row = (k, box, on, value, label) => `<div class="grid grid-cols-2 gap-2 items-center bg-low rounded p-2">${K(box, label, on)}<input class="ctl" type="number" min="0" step="0.01" name="${k}" value="${esc(value)}" placeholder="المبلغ"></div>`;
  const own = c === 'separate';
  return `<b>أتعابي على المستخلص ده</b>
    <div class="text-xs text-secondary">سعر العقد: ${combined ? `تأمينات وعمالة سوا ${safeMoney(op.priceCombined)}` : `تأمينات ${safeMoney(op?.priceIns)} — عمالة ${safeMoney(op?.priceLabor)}`}</div>
    ${S('feeChange', 'سعر المستخلص ده', [['', 'زي العقد'], ['separate', 'منفصلين: سعر للتأمينات وسعر للعمالة'], ['extra', 'زيادة على سعر العقد'], ['discount', 'تخفيض من سعر العقد']], c)}
    <div data-chg="contract" class="flex flex-col gap-2">${combined ? K('myBoth', 'احسب أتعاب التأمينات والعمالة', p.both.on) : K('myIns', 'احسب أتعاب التأمينات', p.ins.on) + K('myLab', 'احسب أتعاب العمالة', p.lab.on)}</div>
    <div data-chg="separate" class="flex flex-col gap-2">${row('feeIns', 'sIns', own ? p.ins.on : true, own ? e.feeIns : '', 'تأمينات عليا')}${row('feeLab', 'sLab', own ? p.lab.on : true, own ? e.feeLab : '', 'عمالة عليا')}</div>
    <div data-chg="extra">${F('feeExtra', '<span data-extra-label>المبلغ</span>', p.extra ? Math.abs(p.extra) : '', 'number', 'step="0.01" min="0"')}</div>
    <div data-reason class="flex flex-col gap-2 bg-warning text-on-warning rounded p-2"><b>⚠️ السعر مختلف عن العقد</b><div data-diff class="font-semibold"></div>${F('feeReason', 'السبب', e.feeReason || '')}${K('feeReasonFront', 'أظهر السبب والسعر القديم والجديد في الفرونت', !!e.feeReasonFront)}</div>`;
}
function readFees(d, op) {
  const pick = d.get('feeChange') || '', c = pick === 'discount' ? 'extra' : pick, combined = op?.pricingMode === 'combined';
  let myIns, myLab, myBoth;
  if (c === 'separate') { myIns = d.has('sIns'); myLab = d.has('sLab'); myBoth = myIns || myLab; }
  else if (combined) { myIns = myLab = myBoth = d.has('myBoth'); }
  else { myIns = d.has('myIns'); myLab = d.has('myLab'); myBoth = myIns || myLab; }
  return { noFee: false, feeChange: c, feeMode: c === 'separate' ? 'separate' : combined ? 'combined' : 'separate', myIns, myLab, myBoth,
    feeIns: c === 'separate' ? safeNum(d.get('feeIns')) : 0, feeLab: c === 'separate' ? safeNum(d.get('feeLab')) : 0, feeBoth: 0,
    feeExtra: c === 'extra' ? (pick === 'discount' ? -1 : 1) * Math.abs(safeNum(d.get('feeExtra'))) : 0,
    feeReason: c ? String(d.get('feeReason') || '').trim() : '', feeReasonFront: !!c && d.has('feeReasonFront') };
}
function bindFees(f, op) {
  const run = () => {
    const c = f.elements.feeChange.value, shown = c === 'discount' ? 'extra' : c;
    $$('[data-chg]', f).forEach(b => { b.hidden = b.dataset.chg === 'contract' ? c === 'separate' : b.dataset.chg !== shown; });
    $('[data-extra-label]', f).textContent = c === 'discount' ? 'مبلغ التخفيض' : 'مبلغ الزيادة';
    $('[data-reason]', f).hidden = !c;
    if (c) $('[data-diff]', f).textContent = g().feeDiff({ ...readFees(new FormData(f), op) }, op);
  };
  f.addEventListener('change', run); f.addEventListener('input', run); run();
}
/* كل مرحلة ما تتفتحش غير لما اللي قبلها يتعلّم */
function bindStepOrder(f, rules, blocked = []) {
  const box = n => f.elements[n + '_done'];
  const run = () => rules.forEach(([name, need]) => {
    const el = box(name); if (!el) return;
    el.disabled = !box(need)?.checked || (blocked.includes(name) && !el.checked);
    if (el.disabled) el.checked = false;
    el.closest('.step-row').hidden = el.disabled;
  });
  /* خانات الحساب تظهر لما ييجي وقتها أو لو فيها بيانات */
  const money = () => $$('[data-money]', f).forEach(w => {
    const k = w.dataset.money, filled = $$('input', w).some(i => i.value !== '');
    w.hidden = !(filled || box(k === 'ins' ? 'i3' : 'l0')?.checked);
    const over = Number(f.elements[k + 'Paid']?.value || 0) > Number(w.dataset.est) + 0.009;
    ['Extra', 'Target'].forEach(n => { const el = f.elements[k + n]; if (el) el.closest('label').hidden = !over; });
  });
  const note = () => { const w = $('[data-blocked]', f); if (w) w.hidden = !box('i2')?.checked; };
  const certs = () => $$('[data-cert]', f).forEach(w => { w.hidden = !(box(w.dataset.cert)?.checked || $('[data-list]', w)?.children.length); });
  const all = () => { run(); money(); note(); certs(); };
  f.addEventListener('change', all); f.addEventListener('input', money); all();
}
const fileBase_ = (k, e) => g().fileBase(k, e);
const info = m => confirmBox(m, 'تمام');
const urlsOf = x => [...(x?.attachments || []), ...(x?.docFiles || [])].map(a => a.url);
const sharedName = o => db.ops.some(x => x.id !== o.id && x.name === o.name);
const renameOpFolder = (o, to) => folderAction('renameFolder', sharedName(o) ? '' : o.name, to, o.id);
/* امسح من الدرايف الملفات اللي مبقاش حد مستخدمها */
async function trashUnused(urls, skipReq) {
  const used = new Set([...db.ops, ...db.extracts, ...(db.requests || []).filter(r => r.id !== skipReq && r.status === 'pending').map(r => r.payload)].flatMap(urlsOf));
  for (const u of new Set(urls)) if (u && !used.has(u)) await trashFile(u);
}
/* فلوس أو فواتير مربوطة بالبنود دي */
function blockers(ids) {
  const set = new Set(ids), out = [];
  const money = db.payments.flatMap(p => p.allocations || []).filter(a => set.has(a.itemId)).reduce((t, a) => t + safeNum(a.amount), 0);
  if (money > 0.009) out.push(`فلوس ${safeMoney(money)} ج.م (انقلها من «تعديل التوزيع» أو امسح الدفعة)`);
  db.invoices.filter(i => i.type !== 'statement' && [...i.items, ...(i.deferred || [])].some(x => set.has(x.id))).forEach(i => out.push(`فاتورة ${i.no} (امسحها الأول)`));
  return out;
}
const fileLinks = list => (list || []).length ? `<div class="flex flex-wrap gap-2">${list.map(a => `<a class="btn btn-o" target="_blank" rel="noopener" href="${esc(driveUrl(a))}">📎 ${esc(a.title || ATTACH[a.kind] || 'مرفق')}: ${esc(a.name)}</a>`).join('')}</div>` : '';

/* تنبيه: زيادة لسه ما اتحددش تتسوى فين في نفس العملية */
function pendingNotice(op) {
  const lines = [];
  for (const [k, t] of [['ins', 'تأمينات'], ['labor', 'عمالة']]) g().settlement(op, db.extracts, db.rates, k).forEach(r => { if (r.pending) lines.push(`زيادة ${t} <b>${safeMoney(r.pending)}</b> من ${esc(r.label)} — ${r.waiting}`); });
  return lines.length ? `<div class="bg-warning text-on-warning rounded p-2">⚠️ ${lines.join('<br>')}</div>` : '';
}

function stepRow(p, label, s = {}) {
  return `<div class="step-row grid grid-cols-[1fr_auto] sm:grid-cols-[2fr_1fr_2fr] gap-2 items-center bg-low rounded p-2">${K(p + '_done', label, s?.done)}<input class="ctl" type="date" name="${p}_date" value="${esc(s?.date)}"><input class="ctl col-span-2 sm:col-span-1" name="${p}_note" placeholder="ملاحظة" value="${esc(s?.note)}"></div>`;
}
const readStep = (d, p) => ({ done: d.has(p + '_done'), date: d.get(p + '_date') || (d.has(p + '_done') ? today() : ''), note: String(d.get(p + '_note') || '').trim() });
const fileInputs = keys => keys.map(k => `<label class="fld">رفع ${ATTACH[k]} (PDF أو صورة)<input type="file" data-up-input="${k}" accept="application/pdf,image/*" multiple></label><div data-list="${k}" class="flex flex-col gap-1.5"></div>`).join('');

/* رفع الشهادة يظهر تحت مرحلة «خلص» لما تعلّم عليها */
const certBox = (kind, after) => `<div data-cert="${after}" class="flex flex-col gap-1.5 border-r-4 border-primary pr-3">${fileInputs([kind])}</div>`;
/* الملف بيترفع أول ما تختاره. وعند الحفظ بيتنقل لفولدره ويتسمى بالاسم النهائي. لو قفلت من غير حفظ بيتمسح */
let speed = 80 * 1024; /* بايت في الثانية، تقدير بيتظبط بعد كل رفع */
const tooBig = file => file.size > 10 * 1024 * 1024;
function uploadManager(formEl, { initial, dest, label, placeholder, box }) {
  const items = initial.map(a => ({ ...a, state: 'ok' })), removed = [];
  items.forEach(a => { a.placed = JSON.stringify(dest(a, true)); });
  let dead = false, timer = 0;
  const saveBtn = $('button.btn:not(.btn-o)', formEl);
  const uploading = () => items.filter(a => a.state === 'up');
  const pct = a => Math.min(95, Math.round((Date.now() - a.start) / 1000 * speed / a.size * 100));
  const tick = () => {
    uploading().forEach(a => {
      const row = formEl.querySelector(`[data-item="${a.key}"]`); if (!row) return;
      $('progress', row).value = pct(a); $('.up-pct', row).textContent = `بيرفع… تقريباً ${pct(a)}%`;
    });
    if (saveBtn) { const busy = uploading().length; saveBtn.disabled = !!busy; saveBtn.textContent = busy ? 'استنى الرفع يخلص…' : 'حفظ'; }
    if (!uploading().length) { clearInterval(timer); timer = 0; }
  };
  const draw = () => {
    items.forEach(a => { a.key = a.key || uid('f'); });
    /* كل ملف يظهر تحت خانة الرفع بتاعته */
    const lists = $$('[data-list]', formEl), listOf = a => lists.find(l => l.dataset.list === (a.kind === 'ins' ? 'insurance' : a.kind)) || box;
    const row = a => `<div class="bg-low rounded p-2 text-xs flex flex-col gap-1" data-item="${a.key}">
      <div class="flex items-center justify-between gap-2 flex-wrap">${a.url ? `<a class="underline" target="_blank" rel="noopener" href="${esc(driveUrl(a))}">📎 <b>${esc(label(a))}</b>: ${esc(a.name)}</a>` : `<span>📎 <b>${esc(label(a))}</b>: ${esc(a.name)}</span>`}
        <button type="button" class="btn btn-o !py-0.5 !px-2 text-xs text-error" data-rm>إزالة</button></div>
      <input class="ctl" data-title placeholder="${esc(placeholder(a))}" value="${esc(a.title || '')}">
      ${a.state === 'up' ? `<progress max="100" value="${pct(a)}"></progress><span class="up-pct">بيرفع…</span>` : a.state === 'err' ? `<span class="text-error font-semibold">❌ ${esc(a.error)}</span>` : a.isNew ? '<span class="up-ok">✅ اترفع</span>' : ''}
    </div>`;
    [...lists, ...(lists.includes(box) ? [] : [box])].forEach(l => { l.innerHTML = items.filter(a => listOf(a) === l).map(row).join(''); });
    tick();
  };
  const itemOf = el => items.find(a => a.key === el.closest('[data-item]')?.dataset.item);
  formEl.addEventListener('input', ev => { if (ev.target.matches('[data-title]')) itemOf(ev.target).title = ev.target.value; });
  formEl.addEventListener('click', ev => {
    if (!ev.target.closest('[data-rm]')) return;
    const a = itemOf(ev.target); items.splice(items.indexOf(a), 1); a.gone = true;
    if (a.url) { if (a.isNew) trashFile(a.url); else removed.push(a.url); }
    draw();
  });
  const add = async (kind, file, title = '') => {
    if (tooBig(file)) return toast('الملف أكبر من 10 ميجا.');
    const a = { kind, title, name: file.name, size: file.size || 1, start: Date.now(), state: 'up', isNew: true };
    items.push(a); draw(); timer = timer || setInterval(tick, 500);
    try {
      const where = dest(a, false), up = await upload(file, where);
      speed = Math.max(10240, a.size / Math.max(1, (Date.now() - a.start) / 1000));
      Object.assign(a, { name: up.name, url: up.url, by: me.name, state: 'ok', placed: JSON.stringify(where) });
      if (dead || a.gone) trashFile(a.url);
    } catch (e) { a.state = 'err'; a.error = e?.message || 'فشل الرفع'; }
    draw();
  };
  formEl.addEventListener('change', ev => {
    const input = ev.target.closest('input[type="file"][data-up-input]');
    if (!input?.files?.length) return;
    [...input.files].forEach(file => add(input.dataset.upInput, file));
    input.value = '';
  });
  dlg.addEventListener('close', () => {
    clearInterval(timer);
    if (formEl.dataset.saved) return;
    dead = true; items.filter(a => a.isNew && a.url).forEach(a => trashFile(a.url));
  }, { once: true });
  /* بعد كتابة البيانات: كل ملف يروح فولدره باسمه */
  const commit = async () => {
    if (saveBtn) saveBtn.textContent = 'بيظبط أسماء الملفات…';
    const out = [];
    for (const a of items.filter(x => x.state === 'ok')) {
      const where = dest(a, true), key = JSON.stringify(where);
      if (key !== a.placed) { a.name = (await placeFile(a.url, where.folder, where.base, where.key)) || a.name; a.placed = key; }
      out.push({ kind: a.kind, ...(a.title?.trim() ? { title: a.title.trim() } : {}), name: a.name, url: a.url, ...(a.by ? { by: a.by } : {}) });
    }
    return out;
  };
  draw();
  return { add, commit, busy: () => uploading().length > 0, getRemoved: () => removed };
}
const WAIT = 'استنى لحد ما الرفع يخلص.';
/* مرفقات المستخلص: فولدر العقد ← مستخلصات / تأمينات / عمالة */
function extUploads(f, op, initial, numType) {
  const box = document.createElement('div'); box.className = 'flex flex-col gap-1.5';
  f.insertBefore(box, $('.dlg-actions', f));
  return uploadManager(f, { initial, box, label: a => ATTACH[a.kind] || a.kind,
    placeholder: a => `الاسم (سيبه فاضي يتسمى «${fileBase_(a.kind, numType())}»)`,
    dest: a => ({ folder: [op.name, g().subFolder(a.kind)], base: a.title?.trim() || fileBase_(a.kind, numType()), key: op.id }) });
}

function opForm(op = {}, req = null) {
  const isOwner = !!me.owner;
  const isNew = !op.id || !!req;
  const openedInitially = !!op.fileSteps?.opened?.done;
  const newId = op.id || uid('op');
  const viaRequest = !isOwner && (!op.id || !!req || op.createdBy === 'owner');
  const docsList = Array.isArray(op.docFiles) ? op.docFiles : [];
  const fSteps = fileStepsList();

  const copyBar = op.id ? `<div class="flex flex-wrap gap-3 text-sm bg-low rounded p-2">
    ${op.requestNo ? `<span>طلب الملف: <b class="text-base">${esc(op.requestNo)}</b> ${copyBtn(op.requestNo)}</span>` : ''}
    ${op.insNo ? `<span>تأميني: <b class="text-base">${esc(op.insNo)}</b> ${copyBtn(op.insNo)}</span>` : ''}
    ${op.officeInsNo ? `<span>مكتب: <b class="text-base">${esc(op.officeInsNo)}</b> ${copyBtn(op.officeInsNo)}</span>` : ''}
    ${op.laborNo ? `<span>عمالة: <b class="text-base">${esc(op.laborNo)}</b> ${copyBtn(op.laborNo)}</span>` : ''}
  </div>` : '';

  const num_ = (n, l, v) => F(n, l, v || '', 'number', 'min="0" step="0.01"');
  const mode = op.pricingMode === 'combined' ? 'combined' : 'separate';
  const need = (k, html) => `<div data-need="${k}">${html}</div>`;
  const ownerFields = isOwner ? `
    <b>سعر فتح الملف</b>
    ${grid(S('pricingMode', 'سعر التأمينات والعمالة', [['separate', 'كل واحد لوحده'], ['combined', 'سوا بمبلغ واحد']], mode) +
      `<div data-price="combined">${num_('priceCombined', 'سعر التأمينات والعمالة سوا', op.priceCombined)}</div>` +
      `<div data-price="separate">${num_('priceIns', 'سعر التأمينات', op.priceIns)}</div>` +
      `<div data-price="separate">${num_('priceLabor', 'سعر العمالة', op.priceLabor)}</div>`)}
    ${K('hasFileFee', 'فتح الملف عليه فلوس', op.hasFileFee !== false)}
    <div id="fee-now" class="bg-warning text-on-warning rounded p-2">${K('feeNow', '<b>الملف معايا؟</b> احسبه من دلوقتي في الشغل اللي لسه مخلصش', !!op.feeNow)}</div>
    ${grid(need('ins', F('requestNo', 'رقم طلب ملف التأمينات', op.requestNo)) + need('opened', F('insNo', 'الرقم التأميني', op.insNo)) + need('opened', F('officeInsNo', 'رقم المكتب', op.officeInsNo)) +
      need('docs', F('pct', 'نسبة العملية %', op.pct ?? 0, 'number', 'step="0.01" min="0"')) + need('opened', F('fileYear', 'سنة الملف', op.fileYear)) + need('opened', F('laborNo', 'رقم العمالة', op.laborNo)))}
    <div id="file-locked-note" class="text-xs text-secondary bg-low rounded p-2">النسبة تظهر مع «الورق معايا»، ورقم الطلب مع «اتقدم في التأمينات»، وباقي الأرقام مع «الملف اتفتح».</div>
    <div class="grid sm:grid-cols-2 gap-2">${K('showPaid', 'إظهار المدفوع في الفرونت', op.showPaidInFront ?? true)}${K('showUnpaid', 'إظهار غير المدفوع في الفرونت', op.showUnpaidInFront ?? true)}</div>
    <b>خطوات فتح الملف</b>
    <div class="flex flex-col gap-2">${fSteps.map(([k, t]) => stepRow('f_' + k, t, op.fileSteps?.[k])).join('')}</div>
  ` : '';

  let docUploader;
  form(req ? 'طلب ' + esc(req.byName) + ' — إضافة عملية' : op.id ? 'تعديل العملية' : 'إضافة عملية',
    copyBar +
    grid(F('name', 'اسم العملية', op.name, 'text', 'required') + F('location', 'المكان', op.location) + F('fileNote', 'ملاحظات فتح الملف (تظهر في الفرونت)', op.fileNote || op.notes)) +
    ownerFields +
    `<b>مستندات الملف (إضافة عدة مستندات باسم مخصص)</b>
     <input type="file" id="new-doc-files" accept="application/pdf,image/*" multiple>
     <div id="doc-rows" class="flex flex-col gap-2"></div>` +
    F('notes', 'ملاحظات داخلية', op.notes),
    async d => {
      const gVal = n => String(d.get(n) || '').trim();
      const fileSteps = isOwner ? Object.fromEntries(fSteps.map(([k]) => [k, readStep(d, 'f_' + k)])) : (op.fileSteps || {});
      if (isOwner && fileSteps.opened?.done && !fileSteps.ins?.done) return 'مينفعش يكون الملف اتفتح ولسا متقدمش في التأمينات.';
      const isOpened = !!fileSteps.opened?.done;
      const priced = isOpened || !!fileSteps.docs?.done;
      const requested = isOpened || !!fileSteps.ins?.done;
      const baseOp = { ...op }; delete baseOp.noFee;
      if (docUploader.busy()) return WAIT;
      if (op.id && op.name && !viaRequest && gVal('name') !== op.name) await renameOpFolder(op, gVal('name'));
      const finalDocs = (await docUploader.commit()).map(({ kind, ...x }) => ({ kind: 'doc', ...x }));
      const dropped = docUploader.getRemoved();

      const rec = {
        ...baseOp,
        id: newId,
        name: gVal('name'), location: gVal('location'), fileNote: gVal('fileNote'), docFiles: finalDocs,
        pct: isOwner ? (priced ? safeNum(gVal('pct')) : 0) : (op.pct ?? 0),
        fileYear: isOwner ? (isOpened ? gVal('fileYear') : '') : (op.fileYear || ''),
        insNo: isOwner ? (isOpened ? gVal('insNo') : '') : (op.insNo || ''),
        officeInsNo: isOwner ? (isOpened ? gVal('officeInsNo') : '') : (op.officeInsNo || ''),
        laborNo: isOwner ? (isOpened ? gVal('laborNo') : '') : (op.laborNo || ''),
        requestNo: isOwner ? (requested ? gVal('requestNo') : '') : (op.requestNo || ''),
        pricingMode: isOwner ? (gVal('pricingMode') === 'combined' ? 'combined' : 'separate') : (op.pricingMode || 'separate'),
        priceIns: isOwner ? safeNum(gVal('priceIns')) : (op.priceIns ?? 0),
        priceLabor: isOwner ? safeNum(gVal('priceLabor')) : (op.priceLabor ?? 0),
        priceCombined: isOwner ? safeNum(gVal('priceCombined')) : (op.priceCombined ?? 0),
        feeNow: isOwner ? !priced && d.has('feeNow') : !!op.feeNow,
        hasFileFee: isOwner ? d.has('hasFileFee') : (op.hasFileFee !== false),
        showPaidInFront: isOwner ? d.has('showPaid') : (op.showPaidInFront ?? true),
        showUnpaidInFront: isOwner ? d.has('showUnpaid') : (op.showUnpaidInFront ?? true),
        fileSteps, notes: gVal('notes')
      };

      if (!isOwner && (!op.id || req)) {
        await submitApproval('add_op', 'ops', rec.id, { ...rec, createdBy: me.uid, createdByName: me.name }, `إضافة عملية ${rec.name}`, req);
        if (!req || (!req.revision && req.status !== 'approved')) await trashUnused(dropped);
        return;
      }
      if (!isOwner && op.id && op.createdBy === 'owner') {
        await submitApproval('edit_op', 'ops', rec.id, rec, `تعديل عملية ${rec.name}`, null, op);
        return;
      }
      if (!rec.createdBy) rec.createdBy = isOwner ? 'owner' : me.uid;
      await save('ops', rec);
      await trashUnused(dropped, req?.id);
      if (req) await save('requests', { ...req, status: 'approved', reviewedAt: new Date().toISOString() });
      await addLog(req ? 'اعتماد طلب' : isNew ? 'إضافة عملية' : 'تعديل عملية', rec.name);
      opId = rec.id;
      render();
    },
    f => {
      const docFiles = $('#new-doc-files', f);
      docUploader = uploadManager(f, { initial: docsList, box: $('#doc-rows', f), label: a => a.title?.trim() || 'عقد',
        placeholder: () => 'اسم المستند (سيبه فاضي يتسمى «عقد»)',
        /* قبل الحفظ: الفولدر الحالي. بعده: الاسم الجديد (إلا لو التعديل لسه طلب) */
        dest: (a, final) => ({ folder: [(final && !(viaRequest && op.name) ? f.elements.name.value.trim() : op.name) || 'مؤقت'], base: a.title?.trim() || 'عقد', ...(final || op.id ? { key: newId } : {}) }) });
      docFiles.addEventListener('change', () => { [...docFiles.files].forEach(file => docUploader.add('doc', file)); docFiles.value = ''; });

      if (!isOwner) return;
      bindStepOrder(f, [['f_ins', 'f_docs'], ['f_labor', 'f_docs'], ['f_opened', 'f_ins']]);
      const openedChk = f.elements.f_opened_done, insChk = f.elements.f_ins_done;
      const syncVisibility = () => {
        if (openedChk.checked && !insChk.checked) openedChk.checked = false;
        const on = { opened: openedChk.checked, ins: openedChk.checked || insChk.checked, docs: openedChk.checked || f.elements.f_docs_done.checked };
        $$('[data-need]', f).forEach(w => { w.hidden = !on[w.dataset.need]; });
        $('#file-locked-note', f).hidden = on.opened;
        const m = f.elements.pricingMode.value;
        $$('[data-price]', f).forEach(w => { w.hidden = w.dataset.price !== m; });
        const price = m === 'combined' ? safeNum(f.elements.priceCombined.value) : safeNum(f.elements.priceIns.value);
        $('#fee-now', f).hidden = on.docs || !f.elements.hasFileFee.checked || price <= 0;
      };
      syncVisibility();
      f.addEventListener('change', syncVisibility); f.addEventListener('input', syncVisibility);
    }
  );
}

function addExtractForm(op, req = null) {
  const isOwner = !!me.owner;
  const live = req?.revision || req?.status === 'approved' ? db.extracts.find(x => x.id === req.targetId) : null;
  const p = live ? { ...req.payload, ...live, attachments: live.attachments.filter(a => a.kind === 'extract') } : req?.payload || {};
  let uploader;
  form((req ? 'طلب ' + esc(req.byName) : 'إضافة مستخلص') + ' — ' + esc(op.name),
    (req ? '<div class="text-xs text-secondary">راجع المرفقات تحت قبل ما تحفظ.</div>' : '') +
    (isOwner ? pendingNotice(op) : '<div class="text-xs text-secondary bg-low rounded p-2">هيتبعت طلب للمالك، والمستخلص يظهر بعد الموافقة.</div>') +
    grid(
      F('num', 'رقم / اسم المستخلص', p.num || '', 'text', 'required') +
      S('type', 'النوع', ['جاري', 'فروق أسعار', 'تعويضات', 'ختامي'].map(x => [x, x]), p.type || 'جاري') +
      F('value', 'القيمة', p.valueExclVat ? (p.valueMode === 'incl' ? r2(p.valueExclVat * (1 + safeNum(db.rates.vat) / 100)) : p.valueExclVat) : '', 'number', 'required min="0.01" step="0.01"') +
      S('mode', 'نوع القيمة', [['incl', 'شاملة الضريبة'], ['excl', 'غير شاملة الضريبة']], p.valueMode || 'incl') +
      F('startDate', 'بداية الأعمال', p.startDate, 'date') +
      F('endDate', 'نهاية الأعمال', p.endDate, 'date') +
      F('knownDate', 'تاريخ العلم إن المستخلص خلص', p.knownDate, 'date') +
      (isOwner ? F('notes', 'ملاحظات', p.notes || '') : '')
    ) + fileInputs(['extract']) + (isOwner ? feeFields({}, op) : ''),
    async d => {
      const n = String(d.get('num')).trim(), type = d.get('type');
      const id = `${op.id}_${encodeURIComponent(type)}_${encodeURIComponent(n)}`;
      if (db.extracts.some(e => e.id !== live?.id && e.opId === op.id && e.type === type && String(e.num).trim() === n)) return 'المستخلص ده متسجل قبل كده بنفس النوع.';
      if (!isOwner && myRequests().some(r => r.status === 'pending' && r.targetId === id && r.id !== req?.id)) return 'فيه طلب للمستخلص ده لسه مستني الموافقة.';
      const value = safeNum(d.get('value'));
      const mode = d.get('mode') === 'incl' ? 'incl' : 'excl';
      const valueExclVat = mode === 'incl' ? r2(value / (1 + safeNum(db.rates.vat) / 100)) : r2(value);
      if (uploader.busy()) return WAIT;
      const rec = {
        id, opId: op.id, num: n, type, valueMode: mode, valueExclVat,
        startDate: d.get('startDate'), endDate: d.get('endDate'), knownDate: d.get('knownDate'),
        notes: isOwner ? d.get('notes') : '', rates: db.rates, attachments: await uploader.commit(),
        createdBy: req ? req.by : isOwner ? 'owner' : me.uid, createdByName: req ? req.byName : me.name, createdAt: req ? req.at : new Date().toISOString()
      };
      if (!isOwner) {
        await submitApproval('add_extract', 'extracts', id, rec, `مستخلص ${n} — ${op.name} — ${safeMoney(rec.valueExclVat)}`, req);
        if (!live) await trashUnused(uploader?.getRemoved() || []);
        return;
      }
      Object.assign(rec, readFees(d, op));
      await save('extracts', rec);
      await trashUnused(uploader?.getRemoved() || [], req?.id);
      if (req) await save('requests', { ...req, status: 'approved', reviewedAt: new Date().toISOString() });
      await addLog(req ? 'اعتماد طلب' : 'إضافة مستخلص', `${op.name} — ${safeExtLabel(rec)} — ${safeMoney(rec.valueExclVat)}`);
    },
    f => {
      uploader = extUploads(f, op, p.attachments || [], () => ({ num: f.elements.num.value.trim(), type: f.elements.type.value }));
      if (isOwner) bindFees(f, op);
    }
  );
}

function editExtractForm(e) {
  const op = opById(e.opId), x = safeEstimates(e, op, db.rates);
  const vatRate = safeNum(e.rates?.vat ?? db.rates.vat);
  const shownValue = r2(safeNum(e.valueExclVat) * (1 + vatRate / 100));
  const extra = [['ignore', 'تجاهل'], ['next_extract', 'تسوية في المستخلص اللي بعده'], ['specific_extract', 'تسوية في مستخلص معين']];
  const settled = k => g().settlement(op, db.extracts, db.rates, k).find(r => r.id === e.id);
  const settleNote = k => { const r = settled(k), t = r && g().excessText(r); return t ? `<div class="bg-info text-on-info rounded p-2">${esc(t)} — المطلوب بعد التسوية: ${safeMoney(r.required)}</div>` : ''; };
  const others = [['', '—'], ...db.extracts.filter(o => o.opId === e.opId && o.id !== e.id).map(o => [o.id, safeExtLabel(o)])];
  const money_ = (k, label, est) => grid(
    F(k + 'Code', 'كود المستخلص', e[k + 'Code']) +
    (k === 'ins' ? F('insExtractNo', 'رقم المستخلص في التأمينات', e.insExtractNo || '') : '') +
    F(k + 'Required', 'المبلغ المطلوب', e[k + 'Required'], 'number', 'step="0.01" min="0"') +
    F(k + 'Paid', `المدفوع (الحسبة ${safeMoney(est)})`, e[k + 'Paid'], 'number', 'step="0.01" min="0"') +
    S(k + 'Extra', 'لو المدفوع أكبر من الحسبة', extra, e[k + 'Extra'] || 'ignore') +
    S(k + 'Target', 'مستخلص التسوية', others, e[k + 'Target'] || '')
  ).replace(/^/, `<div data-money="${k}" data-est="${est}" class="flex flex-col gap-2"><b>${label}</b>${settleNote(k)}`) + '</div>';

  const codeBar = (e.insCode || e.laborCode || e.insExtractNo) ? `<div class="flex flex-wrap gap-3 text-sm bg-low rounded p-2">
    ${e.insExtractNo ? `<span>رقم مستخلص التأمينات: <b class="text-base">${esc(e.insExtractNo)}</b> ${copyBtn(e.insExtractNo)}</span>` : ''}
    ${e.insCode ? `<span>كود التأمينات: <b class="text-base">${esc(e.insCode)}</b> ${copyBtn(e.insCode)}</span>` : ''}
    ${e.laborCode ? `<span>كود العمالة: <b class="text-base">${esc(e.laborCode)}</b> ${copyBtn(e.laborCode)}</span>` : ''}
  </div>` : '';

  const iSteps = insStepsList(), lSteps = labStepsList();
  const fileOpened = !!op.fileSteps?.opened?.done;
  let uploader;
  form('متابعة — ' + esc(safeExtLabel(e)),
    pendingNotice(op) + codeBar +
    grid(F('value', 'القيمة', shownValue, 'number', 'step="0.01" min="0.01" required') + S('mode', 'نوع القيمة', [['incl', 'شاملة الضريبة'], ['excl', 'غير شاملة الضريبة']], 'incl') + F('knownDate', 'تاريخ العلم', e.knownDate, 'date') + F('startDate', 'بداية الأعمال', e.startDate, 'date') + F('endDate', 'نهاية الأعمال', e.endDate, 'date')) +
    F('notes', 'ملاحظات', e.notes) + (!me.owner ? '' : packOfExt(e) ? '<div class="bg-info text-on-info rounded p-2">المستخلص ده ضمن باكدج. سعره بيتعدل من «باكدج سعر» في العملية.</div>' : feeFields(e, op)) +
    '<b>مسار التأمينات</b><div class="text-xs text-secondary">كل مرحلة بتظهر لما تعلّم على اللي قبلها.</div>' + iSteps.map((t, i) => stepRow('i' + i, `${i + 1}. ${t}`, e.insSteps?.[i]) + (i === 2 && !fileOpened ? '<div data-blocked class="bg-warning text-on-warning rounded p-2" hidden>⚠️ ملف التأمينات لسه ما اتفتحش. تكمل بعد ما تعلّم «الملف اتفتح» في العقد.</div>' : '') + (i === 5 ? certBox('insurance', 'i5') : '')).join('') + money_('ins', 'حساب التأمينات', x.ins) +
    '<b>مسار العمالة</b>' + stepRow('lh', 'الورق معايا (العمالة)', e.laborHave) + lSteps.map((t, i) => stepRow('l' + i, `${i + 1}. ${t}`, e.laborSteps?.[i]) + (i === 2 ? certBox('labor', 'l2') : '')).join('') + money_('labor', 'حساب العمالة', x.labor) +
    stepRow('cert', 'اتقدمت الشهادات في الجهاز', e.cert) + '<b>المرفقات</b>' +
    fileInputs(['extract']) + filesBlock('مستندات العقد', docsOf(op)),
    async d => {
      const insSteps = iSteps.map((_, i) => readStep(d, 'i' + i)), laborSteps = lSteps.map((_, i) => readStep(d, 'l' + i));
      const skipped = a => a.some((s, i) => s.done && i && !a[i - 1].done);
      if (skipped(insSteps) || skipped(laborSteps)) return 'المراحل لازم تكون بالترتيب.';
      if (insSteps[5]?.done && !insSteps[3]?.done) return 'مينفعش التأمينات تخلص قبل التقديم (مرحلة 4).';
      if (laborSteps[0]?.done && !insSteps[1]?.done) return 'العمالة ما تبدأش قبل "خلص ومع المهندسة".';
      const newly = (now, old, i) => now[i]?.done && !old?.[i]?.done;
      if (!fileOpened && [3, 4, 5].some(i => newly(insSteps, e.insSteps, i))) return 'ملف التأمينات لسه ما اتفتحش.';
      if (uploader.busy()) return WAIT;
      const rawVal = safeNum(d.get('value'));
      const mode = d.get('mode') === 'incl' ? 'incl' : 'excl';
      const valueExclVat = mode === 'incl' ? r2(rawVal / (1 + vatRate / 100)) : r2(rawVal);
      const attachments = await uploader.commit();
      const rec = { ...e, valueMode: mode, valueExclVat, ...(me.owner && !packOfExt(e) ? readFees(d, op) : {}), insExtractNo: d.get('insExtractNo') || '', insSteps, laborSteps, laborHave: readStep(d, 'lh'), cert: readStep(d, 'cert'), attachments };
      for (const k of ['knownDate', 'startDate', 'endDate', 'notes', 'insCode', 'insRequired', 'insPaid', 'insExtra', 'insTarget', 'laborCode', 'laborRequired', 'laborPaid', 'laborExtra', 'laborTarget']) rec[k] = d.get(k) || '';
      if (!me.owner && e.createdBy === 'owner') {
        await submitApproval('edit_extract', 'extracts', rec.id, rec, `تعديل ${safeExtLabel(rec)} — ${op.name}`, null, e);
        return;
      }
      await save('extracts', rec);
      await trashUnused(uploader.getRemoved());
      await addLog('تحديث مستخلص', `${op.name} — ${safeExtLabel(rec)} — ${safeExtractStatus(rec).text}`);
    },
    f => {
      uploader = extUploads(f, op, e.attachments || [], () => e);
      if (me.owner && !packOfExt(e)) bindFees(f, op);
      bindStepOrder(f, [...iSteps.slice(1).map((_, i) => ['i' + (i + 1), 'i' + i]), ['l0', 'i1'], ...lSteps.slice(1).map((_, i) => ['l' + (i + 1), 'l' + i]), ['cert', 'i5']], fileOpened ? [] : ['i3', 'i4', 'i5']);
    }
  );
}

/* اختيار المستخلصات اللي الفلوس تتحسب عليها */
const openLines = () => { const s = safeStatement(db, 'all'); return [...s.items.filter(i => i.remaining > 0.009), ...s.pending.filter(i => i.remaining > 0.009).map(i => ({ ...i, waiting: true }))]; };
const linesHtml = lines => lines.map((i, n) => `<div class="pay-line bg-low rounded p-2" data-op="${esc(i.opId)}">
  <label class="flex items-center gap-2"><input type="checkbox" name="pick_${n}" data-n="${n}"><span><b>${esc(i.opName)}</b> — ${esc(i.label)} ${i.waiting ? '<span class="chip bg-warning text-on-warning">لسه مخلصش</span>' : ''}<span class="block text-xs text-secondary">باقي ${safeMoney(i.remaining)}</span></span></label>
  <input class="ctl" type="number" step="0.01" min="0" name="amt_${n}" data-n="${n}" placeholder="المبلغ" disabled></div>`).join('') || '<div class="text-muted text-sm">مفيش مستخلصات مفتوحة.</div>';
/* يوزع المبلغ على اللي خلص بالترتيب */
function autoSplit(lines, total, taken = []) {
  const out = taken.map(a => ({ ...a }));
  let left = r2(total - out.reduce((t, a) => t + a.amount, 0));
  for (const l of lines) {
    if (left <= 0.009 || l.waiting) continue;
    const had = out.find(a => a.itemId === l.id), take = r2(Math.min(left, l.remaining - (had?.amount || 0)));
    if (take <= 0.009) continue;
    if (had) had.amount = r2(had.amount + take); else out.push({ itemId: l.id, amount: take });
    left = r2(left - take);
  }
  return out;
}
/* لما تعلّم على مستخلص ياخد من الفلوس اللي فاضلة، وتقدر تغيّر المبلغ */
function bindLines(f, lines, total) {
  const summary = $('#pay-summary', f);
  const picked = () => r2(lines.reduce((t, _, n) => t + (f.elements['pick_' + n]?.checked ? safeNum(f.elements['amt_' + n].value) : 0), 0));
  const show = () => { const left = r2(total() - picked()); summary.innerHTML = `<span>المبلغ: <b>${safeMoney(total())}</b></span><span>اتوزع: <b>${safeMoney(picked())}</b></span><span class="${left < 0 ? 'text-error' : 'text-primary'}">لسه ما اتوزعش: <b>${safeMoney(left)}</b></span>`; };
  f.addEventListener('change', ev => {
    const n = ev.target.dataset.n;
    if (n !== undefined && ev.target.type === 'checkbox') {
      const inp = f.elements['amt_' + n]; inp.disabled = !ev.target.checked; inp.value = '';
      if (ev.target.checked) inp.value = r2(Math.max(0, Math.min(lines[n].remaining, total() - picked()))) || '';
    }
    show();
  });
  f.addEventListener('input', show);
  $('[data-auto]', f)?.addEventListener('click', () => {
    const done = new Map(autoSplit(lines, total()).map(a => [a.itemId, a.amount]));
    lines.forEach((l, n) => { const v = l.waiting ? 0 : done.get(l.id); f.elements['pick_' + n].checked = !!v; f.elements['amt_' + n].disabled = !v; f.elements['amt_' + n].value = v || ''; });
    show();
  });
  show();
}
const autoBtn = '<button type="button" class="btn btn-o" data-auto>وزّع تلقائي على اللي خلص</button>';
function readLines(d, lines, total) {
  const out = [];
  for (const [n, line] of lines.entries()) {
    if (!d.has('pick_' + n)) continue;
    const amount = r2(safeNum(d.get('amt_' + n)));
    if (amount > line.remaining + 0.009) return { error: `${line.label}: المبلغ أكبر من الباقي عليه.` };
    if (amount > 0) out.push({ itemId: line.id, amount });
  }
  if (r2(out.reduce((t, a) => t + a.amount, 0)) > total + 0.009) return { error: 'اللي وزعته أكبر من المبلغ.' };
  return { list: out };
}

function paymentForm() {
  const lines = openLines();
  form('تسجيل دفعة',
    grid(F('amount', 'المبلغ المحصّل', '', 'number', 'required min="0.01" step="0.01"') + F('date', 'التاريخ', today(), 'date', 'required') + F('note', 'طريقة الدفع / ملاحظة')) +
    S('op', 'الدفعة دي تبع', [['bulk', 'حساب مجمع'], ...db.ops.map(o => [o.id, o.name])], scope === 'all' ? 'bulk' : scope) +
    `<b>تتحسب على أنهي مستخلص؟</b><div class="text-xs text-secondary">اختار المستخلصات، أو دوس التوزيع التلقائي.</div>${autoBtn}${linesHtml(lines)}<div id="pay-summary" class="text-xs bg-low rounded p-2 flex flex-wrap gap-3"></div>`,
    async d => {
      const amount = r2(safeNum(d.get('amount'))), r = readLines(d, lines, amount);
      if (r.error) return r.error;
      let allocations = r.list;
      const op = d.get('op'), mine = lines.filter(l => op === 'bulk' || l.opId === op), full = autoSplit(mine, amount, allocations);
      const extra = r2(full.reduce((t, a) => t + a.amount, 0) - allocations.reduce((t, a) => t + a.amount, 0));
      if (extra > 0.009 && await confirmBox(`فيه ${safeMoney(extra)} لسه ما اتوزعش، وفيه شغل خلص عليه فلوس. أوزعها عليه؟`, 'أيوه وزّعها')) allocations = full;
      await save('payments', { id: uid('pay'), opId: op, amount, date: d.get('date'), note: d.get('note') || 'دفعة محصّلة', allocations });
      await addLog('تسجيل دفعة', `${safeMoney(amount)} ج.م`);
    },
    f => {
      const filter = () => $$('.pay-line', f).forEach(el => { el.hidden = f.elements.op.value !== 'bulk' && el.dataset.op !== f.elements.op.value && !$('input[type=checkbox]', el).checked; });
      f.elements.op.addEventListener('change', filter); filter();
      bindLines(f, lines, () => r2(safeNum(f.elements.amount.value)));
    }
  );
}

/* توزيع الرصيد الزيادة على مستخلصات أنت تختارها */
function settleCredit() {
  const free = p => { const st = safeStatement(db, 'all'), known = new Set([...st.items, ...st.pending].map(i => i.id));
    const alias = g().packsOf(db).alias;
    return r2(safeNum(p.amount) - (p.allocations || []).filter(a => known.has(alias[a.itemId] || a.itemId)).reduce((t, a) => t + safeNum(a.amount), 0)); };
  const total = r2(safeStatement(db, 'all').unallocated);
  if (total <= 0.009) return toast('مفيش رصيد زيادة.');
  const lines = openLines();
  form(`توزيع الرصيد (${safeMoney(total)})`, `${autoBtn}${linesHtml(lines)}<div id="pay-summary" class="text-xs bg-low rounded p-2 flex flex-wrap gap-3"></div>`,
    async d => {
      const r = readLines(d, lines, total);
      if (r.error) return r.error;
      if (!r.list.length) return 'اختار مستخلص واحد على الأقل.';
      const queue = r.list.map(a => ({ ...a }));
      for (const p of db.payments.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)))) {
        let credit = free(p); const added = [];
        while (credit > 0.009 && queue.length) {
          const take = r2(Math.min(credit, queue[0].amount));
          added.push({ itemId: queue[0].itemId, amount: take }); credit = r2(credit - take);
          queue[0].amount = r2(queue[0].amount - take); if (queue[0].amount <= 0.009) queue.shift();
        }
        if (added.length) await save('payments', { ...p, allocations: [...(p.allocations || []), ...added] });
      }
      await addLog('توزيع رصيد', `${safeMoney(r.list.reduce((t, a) => t + a.amount, 0))} ج.م`);
    },
    f => bindLines(f, lines, () => total)
  );
}

/* نقل فلوس دفعة من مستخلص لمستخلص */
function editAlloc(id) {
  const p = db.payments.find(x => x.id === id), mine = new Map();
  const alias = g().packsOf(db).alias;
  (p.allocations || []).forEach(a => { const k = alias[a.itemId] || a.itemId; mine.set(k, r2((mine.get(k) || 0) + safeNum(a.amount))); });
  const all = safeStatement(db, 'all'), by = new Map();
  [...all.items, ...all.pending.map(i => ({ ...i, waiting: true }))].forEach(i => {
    const x = by.get(i.id);
    if (x) x.remaining = r2(x.remaining + i.remaining); else by.set(i.id, { ...i, remaining: r2(i.remaining + (mine.get(i.id) || 0)) });
  });
  const lines = [...by.values()].filter(l => l.remaining > 0.009 || mine.has(l.id));
  const amountIn = f => r2(safeNum(f.elements.amount.value));
  form('تعديل دفعة', `${grid(F('amount', 'المبلغ', p.amount, 'number', 'required min="0.01" step="0.01"') + F('date', 'التاريخ', p.date, 'date', 'required') + F('note', 'ملاحظة', p.note))}<b>متوزعة على:</b>${linesHtml(lines)}<div id="pay-summary" class="text-xs bg-low rounded p-2 flex flex-wrap gap-3"></div>`,
    async d => {
      const amount = r2(safeNum(d.get('amount'))), r = readLines(d, lines, amount);
      if (r.error) return r.error;
      await save('payments', { ...p, amount, date: d.get('date'), note: d.get('note') || '', allocations: r.list });
      await addLog('تعديل دفعة', `${safeMoney(amount)} ج.م يوم ${dmy(d.get('date'))}`);
    },
    f => {
      lines.forEach((l, n) => { const v = mine.get(l.id); if (!v) return; f.elements['pick_' + n].checked = true; f.elements['amt_' + n].disabled = false; f.elements['amt_' + n].value = v; });
      bindLines(f, lines, () => amountIn(f));
    }
  );
}

/* فاتورة جديدة أو تعديل فاتورة */
function invoiceForm(inv) {
  const others = db.invoices.filter(i => i.type !== 'statement' && i.id !== inv?.id);
  const billed = {};
  others.forEach(i => i.items.forEach(x => { billed[x.id] = r2((billed[x.id] || 0) + safeNum(x.amount)); }));
  const avail = safeStatement(db, inv ? 'all' : scope).items.map(i => ({ id: i.id, opId: i.opId, opName: i.opName, label: i.label, date: i.date, zero: !!i.zero, amount: r2(i.amount - (billed[i.id] || 0)) })).filter(i => i.amount > 0.009 || (i.zero && billed[i.id] === undefined));
  const rows = [...(inv?.items || []).map(x => { const a = avail.find(v => v.id === x.id); return { ...x, date: x.date || a?.date || '', orig: x.orig ?? x.amount, on: true, max: a?.amount }; }), ...avail.filter(a => !inv?.items.some(x => x.id === a.id)).map(a => ({ ...a, orig: a.amount, on: !inv, max: a.amount }))];
  const nextNo = Math.max(0, ...others.map(i => Number(String(i.no).match(/^\d+$/)?.[0] || 0)), others.length) + 1;
  const totals = d => { let chosen = 0; const rest = [];
    rows.forEach((r, n) => { const v = d.has('x' + n) ? r2(safeNum(d.get('amt' + n))) : 0; chosen = r2(chosen + v); const left = r2((r.max ?? r.amount) - v); if (left > 0.009) rest.push({ id: r.id, amount: left }); });
    return { chosen, rest, restTotal: r2(rest.reduce((t, x) => t + x.amount, 0)) }; };
  form(inv ? 'تعديل فاتورة' : 'إصدار فاتورة',
    grid(F('no', 'رقم الفاتورة', inv?.no || nextNo, 'text', 'required') + F('date', 'التاريخ', inv?.date || today(), 'date', 'required') + F('notes', 'ملاحظات', inv?.notes)) +
    (rows.map((r, n) => `<div class="pay-line bg-low rounded p-2">${K('x' + n, `<b>${esc(r.opName)}</b>${r.date ? ` <span class="text-xs text-muted">تاريخ الانتهاء ${esc(dmy(r.date))}</span>` : ''}`, r.on)}<b class="num text-left">${safeMoney(r.amount)}</b><input type="hidden" name="amt${n}" value="${esc(r.amount)}"><input class="ctl wide" name="lbl${n}" value="${esc(r.label)}">
      <div class="wide part-note">${esc(invoiceAccount([r]).rows[0].text)}${invoiceAccount([r]).rows[0].why ? '<br>' + esc(invoiceAccount([r]).rows[0].why) : ''}</div>`).join('') || '<div class="text-muted">مفيش شغل خلص ومتعملش له فاتورة.</div>') +
    `<div id="inv-total" class="font-semibold"></div><div id="inv-rest" hidden>${S('restMode', '', [['due', 'الباقي يفضل ضمن الشغل اللي خلص'], ['defer', 'الباقي يتنقل للي مخلصش (في الفرونت بس)']], inv?.deferred?.length ? 'defer' : 'due')}</div>` +
    K('visible', 'ظاهرة في الفرونت', inv ? inv.visible : true),
    async d => {
      const items = rows.map((r, n) => d.has('x' + n) ? { id: r.id, opId: r.opId, opName: r.opName, label: String(d.get('lbl' + n)).trim() || r.label, date: r.date || '', orig: r.orig, amount: r2(safeNum(d.get('amt' + n))), ...(r.zero ? { zero: true } : {}) } : null).filter(x => x && (x.amount > 0 || x.zero));
      if (!items.length) return 'اختار بند واحد على الأقل.';
      const t = totals(d);
      const rec = { id: inv?.id || uid('inv'), type: 'invoice', no: d.get('no'), notes: d.get('notes'), date: d.get('date'), items, total: t.chosen, deferred: d.get('restMode') === 'defer' ? t.rest : [], visible: d.has('visible') };
      await save('invoices', rec); await addLog(inv ? 'تعديل فاتورة' : 'إصدار فاتورة', `${rec.no} — ${safeMoney(rec.total)} ج.م`);
    },
    f => {
      const show = () => { const t = totals(new FormData(f)); $('#inv-total', f).textContent = `إجمالي الفاتورة: ${safeMoney(t.chosen)} — الباقي من اللي خلص: ${safeMoney(t.restTotal)}`; $('#inv-rest', f).hidden = t.restTotal <= 0.009; };
      f.addEventListener('input', show); f.addEventListener('change', show); show();
    }
  );
}

/* كشف حساب عن مدة: يتحفظ وتقدر تعدله أو تمسحه أو تخفيه */
function statementForm(st) {
  form(st ? 'تعديل كشف حساب' : 'كشف حساب عن مدة',
    grid(F('no', 'اسم الكشف', st?.no || 'كشف حساب', 'text', 'required') + S('scope', 'العملية', [['all', 'كل العمليات'], ...db.ops.map(o => [o.id, o.name])], st?.scope || scope) +
      F('from', 'من تاريخ (فاضي = من الأول)', st?.from, 'date') + F('to', 'إلى تاريخ (فاضي = لحد دلوقتي)', st?.to || '', 'date') + F('notes', 'ملاحظات', st?.notes)) +
    K('visible', 'ظاهر في الفرونت', st ? st.visible : true) + '<div class="text-xs text-secondary">الكشف بيتحدث لوحده: أي دفعة أو شغل تضيفه أو تعدله أو تمسحه في المدة دي يسمع فيه.</div>',
    async d => {
      const from = d.get('from'), to = d.get('to');
      if (from && to && from > to) return 'تاريخ البداية بعد النهاية.';
      const data = g().periodStatement(db, d.get('scope'), from, to);
      const rec = { id: st?.id || uid('st'), type: 'statement', no: d.get('no'), notes: d.get('notes'), date: today(), scope: d.get('scope'), from, to, ...data, total: data.due, visible: d.has('visible') };
      await save('invoices', rec); await addLog(st ? 'تعديل كشف حساب' : 'كشف حساب جديد', rec.no);
    }
  );
}

const PERMS = [['addExtract', 'يضيف مستخلص'], ['addOp', 'يفتح عملية'], ['edit', 'يعدل المستخلصات والمراحل'], ['manage', 'العمليات والدفعات والفواتير'], ['viewIns', 'يشوف كشف التأمينات'], ['viewArchive', 'يشوف أرشيف العمليات']];
function userForm(u) {
  const p = u?.perms || { addExtract: true };
  form(u ? 'صلاحيات ' + esc(u.name) : 'حساب جديد',
    grid(F('name', 'الاسم', u?.name, 'text', 'required') + F('job', 'الوظيفة', u?.job) +
      F('username', 'اسم الدخول (إنجليزي)', u?.username || '', 'text', 'required') + F('pass', u ? 'كلمة سر جديدة (سيبها فاضية لو مش هتغيرها)' : 'كلمة مرور', '', 'text', u ? 'minlength="6"' : 'required minlength="6"')) +
    '<b>الصلاحيات</b>' + PERMS.map(([k, t]) => K(k, t, p[k])).join('') +
    '<b>العمليات المتاحة</b>' + db.ops.map(o => K('op_' + o.id, esc(o.name), p.ops?.includes(o.id))).join('') +
    (u ? K('disabled', 'إيقاف الحساب', u.disabled) : ''),
    async d => {
      const perms = { ...Object.fromEntries(PERMS.map(([k]) => [k, d.has(k)])), ops: db.ops.filter(o => d.has('op_' + o.id)).map(o => o.id) };
      if (u) {
        const nu = { ...u, name: d.get('name'), job: d.get('job'), perms, disabled: d.has('disabled') };
        await save('users', nu);
        await changeUsername(nu, String(d.get('username')));
        nu.username = String(d.get('username')).trim().toLowerCase();
        if (d.get('pass')) await setUserPassword(nu, String(d.get('pass')));
      }
      else await createUser({ name: d.get('name'), job: d.get('job'), username: d.get('username'), pass: d.get('pass'), perms });
      await addLog(u ? 'تعديل صلاحيات' : 'إنشاء حساب', d.get('name'));
    }
  );
}
const ratesForm = () => form('النسب', grid(F('vat', 'ضريبة %', db.rates.vat, 'number', 'step="0.01"') + F('ins', 'تأمينات %', db.rates.ins, 'number', 'step="0.01"') + F('labor', 'عمالة %', db.rates.labor, 'number', 'step="0.01"') + F('laborAdd', 'ثابت العمالة', db.rates.laborAdd, 'number', 'step="0.01"') + F('round', 'تقريب العمالة', db.rates.round, 'number', 'min="1"')),
  async d => { await saveRates(Object.fromEntries([...d].map(([k, v]) => [k, safeNum(v)]))); await addLog('تعديل النسب', ''); });

function logAccessForm() {
  const lc = db.logConfig || { viewers: [], mode: 'all', users: [] };
  form('صلاحية سجل النشاط',
    S('mode', 'نطاق المشاهدة للمصرّح لهم', [['all', 'حركات الكل'], ['selected', 'حركات مستخدمين محددين']], lc.mode || 'all') +
    '<b>مين يشوف سجل النشاط</b>' + db.users.map(u => K('v_' + u.id, esc(u.name), lc.viewers?.includes(u.id))).join('') +
    '<b>لو اخترت مستخدمين محددين</b>' + db.users.map(u => K('u_' + u.id, esc(u.name), lc.users?.includes(u.id))).join(''),
    async d => {
      const cfg = { mode: d.get('mode') === 'selected' ? 'selected' : 'all', viewers: db.users.filter(u => d.has('v_' + u.id)).map(u => u.id), users: db.users.filter(u => d.has('u_' + u.id)).map(u => u.id) };
      await save('logConfig', { id: 'logConfig', ...cfg });
      db.logConfig = cfg;
      render();
    }
  );
}

/* ---------- باكدج: كذا مستخلص بسعر واحد ---------- */
const packOfExt = e => (opById(e.opId)?.packs || []).find(k => k.members.includes(e.id));
const membersOf = k => db.extracts.filter(e => k.members.includes(e.id)).sort(g().extOrder);
const packNames = (k, op) => g().packInfo({ op, pack: k, members: membersOf(k) }).label;
const invoiced = ids => db.invoices.filter(i => i.type !== 'statement' && [...i.items, ...(i.deferred || [])].some(x => ids.includes(x.id)));
const paidOn = ids => r2(db.payments.flatMap(p => p.allocations || []).filter(a => ids.includes(a.itemId)).reduce((t, a) => t + safeNum(a.amount), 0));
function packForm(op, pack) {
  const taken = new Set((op.packs || []).filter(k => k.id !== pack?.id).flatMap(k => k.members));
  const list = db.extracts.filter(e => e.opId === op.id && !taken.has(e.id)).sort(g().extOrder);
  if (list.length < 2) return toast('محتاج مستخلصين على الأقل مش في باكدج تانية.');
  if (pack && invoiced([pack.id]).length) return info(`الباكدج دي في فاتورة ${invoiced([pack.id]).map(i => i.no).join('، ')}. امسح الفاتورة الأول.`);
  form((pack ? 'تعديل باكدج' : 'باكدج سعر') + ' — ' + esc(op.name),
    '<div class="text-xs text-secondary">علّم على المستخلصات اللي هيبقوا مع بعض بسعر واحد. هيظهروا سطر واحد في الفاتورة وكشف الحساب.</div>' +
    (op.pricingMode === 'combined' ? '<div class="text-xs text-secondary">العقد «تأمينات وعمالة سوا»، فالاتنين داخلين.</div>' : '<div class="text-xs text-secondary">ولكل مستخلص اختار: تأمينات، عمالة، أو الاتنين. اللي مش متعلّم عليه مش هيتحسب عليك.</div>') +
    list.map(e => {
      const on = !!pack?.members.includes(e.id), p = g().packParts({ op, pack: on ? pack : null }, e);
      return `<div class="bg-low rounded p-2">${K('m_' + e.id, esc(safeExtLabel(e)), on)}${op.pricingMode === 'combined' ? '' : `<div data-parts="${esc(e.id)}" class="flex gap-5 pr-6 mt-1" ${on ? '' : 'hidden'}>${K('pi_' + e.id, 'تأمينات', p.ins)}${K('pl_' + e.id, 'عمالة', p.lab)}</div>`}</div>`;
    }).join('') +
    grid(F('price', 'سعر الباكدج كلها', pack ? pack.price : (g().opFee(op) || 1500), 'number', 'required min="0" step="0.01"') + F('reason', 'السبب', pack?.reason || '')) +
    K('front', 'أظهر السبب والسعر القديم والجديد في الفرونت', !!pack?.front),
    async d => {
      const members = list.filter(e => d.has('m_' + e.id)).map(e => e.id), price = r2(d.get('price'));
      if (members.length < 2) return 'اختار مستخلصين على الأقل.';
      const inv = invoiced(members);
      if (inv.length) return `فيه مستخلص منهم في فاتورة ${inv.map(i => i.no).join('، ')}. امسحها الأول.`;
      const paid = paidOn(pack ? [...members, pack.id] : members);
      if (paid > price + 0.009) return `اندفع عليهم ${safeMoney(paid)} وده أكتر من سعر الباكدج. عدّل توزيع الدفعة الأول.`;
      const rec = { id: pack?.id || uid('pack'), members, price, reason: String(d.get('reason') || '').trim(), front: d.has('front') };
      if (op.pricingMode !== 'combined') {
        rec.parts = Object.fromEntries(members.map(id => [id, { ins: d.has('pi_' + id), lab: d.has('pl_' + id) }]));
        const none = list.find(e => members.includes(e.id) && !rec.parts[e.id].ins && !rec.parts[e.id].lab);
        if (none) return `${safeExtLabel(none)}: اختار تأمينات أو عمالة، أو شيله من الباكدج.`;
      }
      await save('ops', { ...op, packs: [...(op.packs || []).filter(k => k.id !== rec.id), rec] });
      await addLog(pack ? 'تعديل باكدج' : 'باكدج سعر', `${op.name} — ${packNames(rec, op)} — ${safeMoney(price)}`);
    },
    f => f.addEventListener('change', ev => {
      if (!ev.target.name?.startsWith('m_')) return;
      const box = $(`[data-parts="${CSS.escape(ev.target.name.slice(2))}"]`, f);
      if (box) box.hidden = !ev.target.checked;
    })
  );
}
const packsCard = op => (op.packs || []).length ? `<div class="card mb-2 flex flex-col gap-2"><b>الباكدجات</b>${op.packs.map(k => `<div class="flex items-center justify-between gap-2 flex-wrap bg-low rounded p-2"><span>${esc(packNames(k, op))} — <b class="num">${safeMoney(k.price)}</b> ج.م${k.reason ? ` <span class="text-xs text-muted">${esc(k.reason)}</span>` : ''}</span>${me.owner ? `<span class="flex gap-2">${btn('edit-pack', 'تعديل', op.id + '|' + k.id)}${btn('del-pack', 'فك الباكدج', op.id + '|' + k.id, 'btn-d')}</span>` : ''}</div>`).join('')}</div>` : '';

/* ---------- الشاشات ---------- */
const docsOf = op => (op?.docFiles || []).map(a => ({ ...a, title: a.title || 'عقد' }));
const filesBlock = (title, list) => `<b>${title}</b>${fileLinks(list) || '<div class="text-muted text-sm">مفيش.</div>'}`;
function showDialog(title, body) {
  dlg.innerHTML = `<div class="p-5 flex flex-col gap-3"><h2 class="font-head text-lg font-semibold">${title}</h2>${body}<div class="dlg-actions"><button type="button" class="btn btn-o" data-close>إغلاق</button></div></div>`;
  $('[data-close]', dlg).onclick = () => dlg.close();
  dlg.showModal();
}
/* متابعة من غير تعديل: الحالة والمراحل والمرفقات */
function followDialog(e) {
  const op = opById(e.opId);
  const steps = (names, list) => names.map((t, i) => list?.[i]?.done ? `<div>✅ ${esc(t)} <span class="num text-xs text-muted">${esc(dmy(list[i].date))}</span></div>` : '').join('') || '<div class="text-muted text-sm">لسه.</div>';
  showDialog(`${esc(op.name)} — ${esc(safeExtLabel(e))}`, `<div>${chip(safeExtractStatus(e))}</div><b>مسار التأمينات</b>${steps(insStepsList(), e.insSteps)}<b>مسار العمالة</b>${e.laborHave?.done ? `<div>✅ الورق معايا <span class="num text-xs text-muted">${esc(dmy(e.laborHave.date))}</span></div>` : ''}${steps(labStepsList(), e.laborSteps)}
    ${filesBlock('مرفقات المستخلص', e.attachments)}${filesBlock('مستندات العقد', docsOf(op))}`);
}
/* أزرار العملية والباكدجات وجدول المستخلصات */
function opBody(op, archived, wrap) {
  const list = db.extracts.filter(e => e.opId === op.id).sort(g().extOrder);
  return `<div class="flex gap-2 flex-wrap mb-2">${(op.docFiles || []).length ? btn('op-files', `📎 مستندات العقد (${op.docFiles.length})`, op.id) : ''}${!archived && can('addExtract') ? btn('new-ext', '+ إضافة مستخلص', op.id, '') : ''}${(can('manage') || can('edit')) ? btn('edit-op', 'تعديل العملية', op.id) : ''}${me.owner && list.length > 1 ? btn('pack', 'باكدج سعر', op.id) : ''}${(me.owner || can('manage')) ? btn(archived ? 'unarchive' : 'archive', archived ? 'رجوع من الأرشيف' : 'أرشفة', op.id) : ''}${me.owner ? btn('del-op', 'حذف العملية', op.id, 'btn-d') : ''}</div>
  ${packsCard(op)}${wrap(table(['المستخلص', 'بدون ضريبة', 'شامل الضريبة', 'التأمينات', 'العمالة', 'الحالة', 'أضافه', 'إجراء'], list.map(e => { const x = safeEstimates(e, op, db.rates); return `<tr><td>${esc(safeExtLabel(e))}</td><td class="num">${safeMoney(x.excl)}</td><td class="num">${safeMoney(x.incl)}</td><td class="num">${safeMoney(x.ins)}</td><td class="num">${safeMoney(x.labor)}</td><td>${chip(safeExtractStatus(e))}${packOfExt(e) ? '<div class="text-xs text-secondary">📦 ضمن باكدج</div>' : me.owner && g().feeChoiceOf(e) ? `<div class="text-xs text-error">⚠️ السعر مختلف عن العقد${e.feeReason ? ': ' + esc(e.feeReason) : ''}</div>` : ''}</td><td>${esc(e.createdByName)}</td><td class="whitespace-nowrap">${can('edit') ? btn('edit-ext', 'متابعة وتعديل', e.id) : btn('follow-ext', 'متابعة', e.id)} ${me.owner ? btn('del-ext', 'حذف', e.id, 'btn-d') : ''}</td></tr>`; })))}`;
}
function opsView(archived = false) {
  const ops = db.ops.filter(o => canOp(o.id) && safeIsArchived(o, db.extracts) === archived);
  if (!ops.some(o => o.id === opId)) opId = ops[0]?.id || null;
  const op = opById(opId);
  const top = head(archived ? 'أرشيف العمليات' : 'العمليات والمستخلصات') + viewPicker() + `<div class="flex gap-2 flex-wrap mb-3">${!archived && (can('manage') || can('addOp')) ? btn('new-op', '+ إضافة عملية', '', '') : ''}${!archived && me.owner ? btn('rates', 'تعديل النسب') : ''}</div>`;
  const none = empty(archived ? 'الأرشيف فاضي.' : 'لا توجد عمليات.');
  if (viewMode() === 'advanced') return top + (ops.map(o => {
    const n = db.extracts.filter(e => e.opId === o.id).length;
    return section('adv-' + o.id, esc(o.name), n + ' مستخلص', `<div class="text-muted mb-2">${esc(o.location)} — ${esc(o.pct)}%</div>${opNumbers(o)}<div class="mt-2">${opBody(o, archived, t => section('adv-ext-' + o.id, 'المستخلصات', n, t))}</div>`);
  }).join('') || none);
  return top + `<div class="grid md:grid-cols-3 gap-2 mb-3">${ops.map(o => `<button class="card text-right ${o.id === opId ? '!border-primary !bg-mid' : ''}" data-act="pick" data-id="${esc(o.id)}"><b>${esc(o.name)}</b><div class="text-muted">${esc(o.location)} — ${esc(o.pct)}%</div>${opNumbers(o)}</button>`).join('') || none}</div>
  ${op ? opBody(op, archived, t => `<div class="card !p-0">${t}</div>`) : ''}`;
}

function accView() {
  const s = safeStatement(db, scope);
  const extraNote = s.unallocated > 0.009 ? `<div class="bg-info text-on-info rounded p-2 mb-3">فيه رصيد <b>${safeMoney(s.unallocated)}</b> ج.م مش محسوب على أي مستخلص.</div>` : '';
  const docs = type => db.invoices.filter(i => (i.type === 'statement') === (type === 'statement')).map(liveDoc);
  const vis = db.front;
  const docSec = (type, key, title) => {
    const st = type === 'statement';
    return section(key, title, docs(type).length, dataTable(key, [
      { label: st ? 'الكشف' : 'الفاتورة', html: i => esc(i.no) + (!st && i.items.some(x => x.orig !== undefined && Math.abs(x.amount - x.orig) > 0.009) ? ' <span class="chip bg-warning text-on-warning">السعر متعدل</span>' : ''), sort: i => String(i.no) },
      { label: 'التاريخ', cls: 'num', html: i => esc(dmy(i.date)), sort: i => i.date || '' },
      { label: st ? 'الرصيد' : 'المبلغ', cls: 'num', html: i => st ? balanceLabel(i.balance) + ': ' + safeMoney(Math.abs(i.balance)) : safeMoney(i.total), sort: i => Number(st ? i.balance : i.total) || 0 },
      ...(st ? [] : [{ label: 'الحساب', html: i => { const a = invoiceAccount(i.items); return a.rest <= 0.009 ? 'اتحاسبت كلها' : `اتحاسب ${safeMoney(a.got)} — باقي ${safeMoney(a.rest)}`; } }]),
      { label: 'الفرونت', html: i => i.visible ? 'ظاهر' : 'مخفي' },
      { label: 'إجراء', cls: 'whitespace-nowrap', html: i => `${btn('print-inv', '🖨 طباعة', i.id)} ${can('manage') ? btn('edit-inv', 'تعديل', i.id) + ' ' + btn('toggle-inv', i.visible ? 'إخفاء' : 'إظهار', i.id) + ' ' + btn('del-inv', 'حذف', i.id, 'btn-d') : ''}` }], docs(type)));
  };
  const moved = r2(s.due - g().statement(db, scope, true).due);
  const movedNote = moved > 0.009 ? `<div class="bg-info text-on-info rounded p-2 mb-3">فيه <b>${safeMoney(moved)}</b> مترحلة لـ«لسه مخلصش»: مش بتظهر في الفرونت ولا كشف الحساب المطبوع لحد ما تعمل بيها فاتورة.</div>` : '';
  const free = scope === 'all' ? 0 : safeStatement(db, 'all').unallocated;
  const freeNote = free > 0.009 && s.balance > 0 ? `<div class="bg-info text-on-info rounded p-2 mb-3">فيه رصيد <b>${safeMoney(free)}</b> لسه ما اتوزعش. لو اتحسب على العملية دي الباقي يبقا <b>${safeMoney(Math.max(0, r2(s.balance - free)))}</b> — دوس «توزيع الرصيد» من الحساب المجمع.</div>` : '';
  const payments = section('payments', 'الدفعات', safeMoney(s.paid), dataTable('payments', [
    { label: 'التاريخ', cls: 'num', html: p => esc(dmy(p.date)), sort: p => p.date || '' }, { label: 'المبلغ', cls: 'num', html: p => safeMoney(p.amount), sort: p => safeNum(p.amount) },
    { label: 'راحت في', html: p => esc(p.to || '—') + (p.note ? `<div class="text-xs text-muted">${esc(p.note)}</div>` : '') },
    { label: 'إجراء', html: p => `${can('manage') ? btn('alloc', 'تعديل', p.id) : ''} ${can('manage') && !p.shared ? btn('del-pay', 'حذف', p.id, 'btn-d') : ''}` }], s.payments, 'لا توجد دفعات.'));
  return head('كشف الحساب والفواتير') + `<div class="flex gap-2 flex-wrap mb-3"><select id="scope" class="ctl !pl-8"><option value="all">حساب مجمع للكل</option>${db.ops.map(o => `<option value="${esc(o.id)}" ${o.id === scope ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select>
    ${can('manage') ? btn('pay', 'تسجيل دفعة', '', 'btn-t') + (s.unallocated > 0.009 ? btn('settle', 'توزيع الرصيد') : '') + btn('invoice', 'إصدار فاتورة', '', '') + btn('statement', 'كشف حساب عن مدة') : ''}${btn('print-st', '🖨 طباعة')}</div>
  ${me.owner ? section('front-vis', '👁 إيه اللي يظهر في الفرونت', '', `<div class="flex flex-col gap-2">${SECTIONS.map(([k, t]) => `<label class="flex items-center gap-2"><input type="checkbox" data-front="${k}" ${showSec(vis, k) ? 'checked' : ''}> ${t}</label>`).join('')}</div>`) : ''}
  ${extraNote}${movedNote}${freeNote}${accountHtml(s, undefined, { payments: false, follow: i => i.id.startsWith('file:') ? (can('manage') || can('edit') ? btn('edit-op', 'متابعة', i.opId) : '') : (can('edit') ? btn('edit-ext', 'متابعة', i.id) : ''), extra: payments + docSec('invoice', 'invoices', 'الفواتير') + docSec('statement', 'statements', 'كشوف الحساب') })}`;
}

function insView() {
  const money_ = v => `<span class="num">${safeMoney(v)}</span>`;
  const col = (label, key) => ({ label, cls: 'num', html: r => safeMoney(r[key]), sort: r => r[key] });
  const block = (k, title) => {
    let total = 0, extra = 0;
    const lists = db.ops.filter(o => canOp(o.id)).map(op => {
      const rows = g().settlement(op, db.extracts, db.rates, k);
      if (!rows.length) return '';
      const paid = rows.reduce((t, r) => t + r.paid, 0), over = rows.reduce((t, r) => t + r.excess, 0); total += paid; extra += over;
      return section(`ins-${k}-${op.id}`, esc(op.name) + (over > 0.009 ? ' <span class="chip bg-warning text-on-warning">فيه زيادة</span>' : ''), safeMoney(paid), dataTable(`ins-${k}-${op.id}`, [
        { label: 'المستخلص', html: r => esc(r.label), sort: r => r.label }, col('الحسبة', 'est'), col('المطلوب بعد التسوية', 'required'), col('المدفوع', 'paid'),
        { label: 'الزيادة والتسوية', html: r => (r.excess ? '<span class="chip bg-warning text-on-warning">بزيادة</span> ' : '') + (esc(g().excessText(r)) || '—') }], rows));
    }).join('');
    return section('ins-' + k, title, safeMoney(total), `<div class="grid grid-cols-2 gap-3 mb-3">${stat('إجمالي المدفوع', total, 'text-secondary')}${stat('إجمالي اللي دخل بزيادة', extra, 'text-primary')}</div>${lists || empty('لا توجد مستخلصات.')}`);
  };
  return head('كشف التأمينات') + block('ins', 'التأمينات') + block('labor', 'العمالة');
}

const logKey = l => new Date(l.at).toLocaleDateString('en-CA');
const logRows = () => {
  const lc = db.logConfig || { mode: 'all', users: [] };
  return db.log.filter(l => {
    if (!me.owner && lc.mode === 'selected' && !(lc.users || []).includes(l.by)) return false;
    if (logMode === 'all') return true;
    const k = logKey(l);
    if (logMode === 'range') return (!logA || k >= logA) && (!logB || k <= logB);
    return !logA || k.startsWith(logA);
  });
};
function logView() {
  const inp = (id, type, v, extra = '') => `<input id="${id}" class="ctl" type="${type}" value="${esc(v)}" ${extra}>`;
  const years = [...new Set(db.log.map(l => logKey(l).slice(0, 4)))].sort().reverse();
  const pickers = logMode === 'day' ? inp('log-a', 'date', logA) : logMode === 'month' ? inp('log-a', 'month', logA)
    : logMode === 'year' ? `<select id="log-a" class="ctl !pl-8"><option value="">اختار السنة</option>${years.map(y => `<option ${y === logA ? 'selected' : ''}>${y}</option>`).join('')}</select>`
    : logMode === 'range' ? `<label class="flex items-center gap-1">من ${inp('log-a', 'date', logA)}</label><label class="flex items-center gap-1">إلى ${inp('log-b', 'date', logB)}</label>` : '';
  const rows = logRows().slice(0, 500);
  return head('سجل النشاط') +
    `<div class="flex gap-2 flex-wrap mb-3 items-center">
      <select id="log-mode" class="ctl !pl-8">${[['all', 'الكل'], ['day', 'يوم'], ['month', 'شهر'], ['year', 'سنة'], ['range', 'مدة محددة']].map(([v, t]) => `<option value="${v}" ${v === logMode ? 'selected' : ''}>${t}</option>`).join('')}</select>
      ${pickers}
      ${me.owner ? btn('log-check', 'تحديد كل المعروض') + btn('del-log-picked', 'حذف المحدد', '', 'btn-d') + btn('log-access', 'صلاحية السجل') : ''}
    </div>
    <div class="card !p-0">${table([...(me.owner ? ['تحديد'] : []), 'المستخدم', 'الإجراء', 'التفاصيل', 'الوقت'], rows.map(l => `<tr>${me.owner ? `<td><input type="checkbox" class="log-pick" value="${esc(l.id)}"></td>` : ''}<td>${esc(l.byName)}</td><td>${esc(l.action)}</td><td>${esc(l.target)}</td><td class="num">${esc(dmy(logKey(l)))} ${new Date(l.at).toLocaleTimeString('en-GB')}</td></tr>`))}</div>`;
}

function approvalsView() {
  const pending = (db.requests || []).filter(r => r.status === 'pending');
  return head('طلبات الاعتماد') + `<div class="card !p-0">${table(['المستخدم', 'الطلب', 'التاريخ', 'إجراء'], pending.map(r => `<tr><td>${esc(r.byName)}</td><td>${esc(r.summary)}${fileLinks(r.payload?.attachments || r.payload?.docFiles)}</td><td class="num">${esc(dmy(r.at.slice(0, 10)))}</td><td class="whitespace-nowrap">${btn('approve-req', 'مراجعة وموافقة', r.id, 'btn-t')} ${btn('reject-req', 'رفض', r.id, 'btn-d')}</td></tr>`), 'لا توجد طلبات معلقة.')}</div>`;
}

const gone = r => (r.status === 'approved' || r.revision) && !(r.targetCol === 'ops' ? db.ops : db.extracts).some(x => x.id === r.targetId);
function myRequestsView() {
  const all = myRequests(), list = all.filter(r => !r.hidden), hidden = all.filter(r => r.hidden);
  const stChip = s => s === 'approved' ? chip({ text: 'تم الاعتماد', tone: 'success' }) : s === 'rejected' ? chip({ text: 'مرفوض', tone: 'error' }) : chip({ text: 'قيد الانتظار', tone: 'warning' });
  const what = r => `${esc(r.summary)}${gone(r) ? ' <span class="chip bg-low">اتمسح من الموقع</span>' : ''}${r.note ? `<div class="text-xs text-error">${esc(r.note)}</div>` : ''}${fileLinks(r.payload?.attachments || r.payload?.docFiles)}`;
  const acts = r => [
    r.type.startsWith('add') && !gone(r) ? btn('edit-req', 'تعديل', r.id) : '',
    btn('cancel-req', 'حذف', r.id, 'btn-d'),
    r.status !== 'pending' ? btn('hide-req', 'إخفاء', r.id) : ''
  ].join(' ');
  const hiddenBox = !hidden.length ? '' : `<div class="mt-4">${btn('toggle-hidden', (showHidden ? 'اقفل المخفية' : 'المخفية') + ` (${hidden.length})`)}</div>` + (showHidden ?
    `<div class="flex gap-2 flex-wrap my-2">${btn('unhide-picked', 'إظهار المحدد', '', 'btn-t')}${btn('unhide-all', 'إظهار الكل')}</div><div class="card !p-0">${table(['تحديد', 'الطلب', 'الحالة'], hidden.map(r => `<tr><td><input type="checkbox" class="hid-pick" value="${esc(r.id)}"></td><td>${what(r)}</td><td>${stChip(r.status)}</td></tr>`))}</div>` : '');
  return head('طلباتي') + (list.some(r => r.status !== 'pending') ? `<div class="mb-2">${btn('hide-done', 'إخفاء كل اللي خلص')}</div>` : '') +
    `<div class="card !p-0">${table(['الطلب', 'التاريخ', 'الحالة', ''], list.map(r => `<tr><td>${what(r)}</td><td class="num">${esc(dmy(r.at.slice(0, 10)))}</td><td>${stChip(r.status)}</td><td>${acts(r)}</td></tr>`), 'لا توجد طلبات.')}</div>` + hiddenBox;
}
const hideReqs = async (ids, hidden) => { for (const id of ids) { const r = db.requests.find(x => x.id === id); if (r) await save('requests', { ...r, hidden }); } };

/* طلب تعديل: كل تغيير لوحده، وتوافق على اللي تختاره */
const EXT_FIELDS = [['num', 'الرقم'], ['type', 'النوع'], ['valueExclVat', 'القيمة بدون ضريبة'], ['startDate', 'بداية الأعمال'], ['endDate', 'نهاية الأعمال'], ['knownDate', 'تاريخ العلم'], ['notes', 'ملاحظات'],
  ['insCode', 'كود التأمينات'], ['insExtractNo', 'رقم المستخلص في التأمينات'], ['insRequired', 'المطلوب للتأمينات'], ['insPaid', 'المدفوع للتأمينات'], ['insExtra', 'تسوية زيادة التأمينات'], ['insTarget', 'مستخلص تسوية التأمينات'],
  ['laborCode', 'كود العمالة'], ['laborRequired', 'المطلوب للعمالة'], ['laborPaid', 'المدفوع للعمالة'], ['laborExtra', 'تسوية زيادة العمالة'], ['laborTarget', 'مستخلص تسوية العمالة']];
const OP_FIELDS = [['name', 'اسم العملية'], ['location', 'المكان'], ['fileNote', 'ملاحظات الملف'], ['notes', 'ملاحظات داخلية']];
function showValue(k, v) {
  if (k.endsWith('Extra')) return { next_extract: 'في المستخلص اللي بعده', specific_extract: 'في مستخلص معين' }[v] || 'تجاهل';
  if (k.endsWith('Target')) { const x = db.extracts.find(e => e.id === v); return x ? safeExtLabel(x) : '—'; }
  return /Date$/.test(k) ? dmy(v) || '—' : String(v ?? '') || '—';
}
function changesOf(isExt, base, next, fields) {
  const out = [], norm = v => v === undefined || v === null || v === 'ignore' ? '' : String(v);
  for (const [k, label] of fields) {
    if (norm(base[k]) === norm(next[k])) continue;
    out.push({ label, from: showValue(k, base[k]), to: showValue(k, next[k]), apply: t => { t[k] = next[k]; if (k === 'valueExclVat') t.valueMode = next.valueMode; } });
  }
  const stepText = s => s?.done ? `✅ ${dmy(s.date)}${s.note ? ' — ' + s.note : ''}` : 'لا';
  const same = (a, b) => !!a?.done === !!b?.done && (!a?.done || (a.date === b.date && (a.note || '') === (b.note || '')));
  if (isExt && next.insSteps) {
    for (const [col, names] of [['insSteps', insStepsList()], ['laborSteps', labStepsList()]]) names.forEach((name, i) => {
      if (same(base[col]?.[i], next[col]?.[i])) return;
      out.push({ label: name, from: stepText(base[col]?.[i]), to: stepText(next[col]?.[i]), apply: t => { t[col] = names.map((_, j) => (j === i ? next[col][i] : t[col]?.[j]) || { done: false, date: '', note: '' }); } });
    });
    if (!same(base.laborHave, next.laborHave)) out.push({ label: 'الورق معايا (العمالة)', from: stepText(base.laborHave), to: stepText(next.laborHave), apply: t => { t.laborHave = next.laborHave; } });
    if (!same(base.cert, next.cert)) out.push({ label: 'اتقدمت الشهادات', from: stepText(base.cert), to: stepText(next.cert), apply: t => { t.cert = next.cert; } });
  }
  const col = isExt ? 'attachments' : 'docFiles', was = base[col] || [], now = next[col] || [];
  const fileName = a => `${a.title || ATTACH[a.kind] || 'عقد'}: ${a.name}`;
  now.filter(a => !was.some(b => b.url === a.url)).forEach(a => out.push({ label: 'ملف جديد', from: '—', to: fileName(a), file: a, apply: t => { t[col] = [...(t[col] || []), a]; } }));
  was.forEach(a => {
    const b = now.find(x => x.url === a.url);
    if (!b) out.push({ label: 'مسح ملف', from: fileName(a), to: '—', apply: t => { t[col] = (t[col] || []).filter(x => x.url !== a.url); } });
    else if (fileName(a) !== fileName(b)) out.push({ label: 'اسم ملف', from: fileName(a), to: fileName(b), apply: t => { t[col] = (t[col] || []).map(x => x.url === a.url ? b : x); } });
  });
  return out;
}
function reviewEdit(r) {
  const isExt = r.targetCol === 'extracts', cur = (isExt ? db.extracts : db.ops).find(x => x.id === r.targetId), p = r.payload;
  if (!cur) return toast('السجل الأصلي اتمسح.');
  /* تعديل على طلب إضافة: الموظف ما يغيرش غير البيانات اللي هو دخلها */
  const added = r.type.startsWith('add');
  const fields = isExt ? (added ? EXT_FIELDS.slice(0, 6) : EXT_FIELDS) : OP_FIELDS;
  let base = added ? cur : r.base || cur, next = p;
  if (added && isExt) next = { ...p, insSteps: undefined, attachments: [...(cur.attachments || []).filter(a => a.kind !== 'extract'), ...(p.attachments || [])] };
  const changes = changesOf(isExt, base, next, fields), col = isExt ? 'attachments' : 'docFiles';
  const rows = changes.map((c, i) => `<label class="flex gap-2 items-start bg-low rounded p-2"><input type="checkbox" name="c${i}" checked><span><b>${esc(c.label)}</b><div class="text-xs">قبل: ${esc(c.from)}</div><div class="text-xs font-semibold">بعد: ${c.file ? `<a class="underline" target="_blank" rel="noopener" href="${esc(driveUrl(c.file))}">${esc(c.to)}</a>` : esc(c.to)}</div></span></label>`).join('');
  form(`تعديل من ${esc(r.byName)}`, `<div>${esc(r.summary)}</div><div class="text-xs text-secondary">شيل العلامة من أي تغيير مش موافق عليه، وبعدين احفظ.</div>${rows || '<div class="text-muted">مفيش تغيير.</div>'}`,
    async d => {
      const picked = changes.filter((_, i) => d.has('c' + i)), refused = changes.filter((_, i) => !d.has('c' + i));
      if (changes.length && !picked.length) return 'لو مش موافق على ولا حاجة، اقفل ودوس «رفض».';
      const result = { ...cur };
      picked.forEach(c => c.apply(result));
      const skipped = a => (a || []).some((s, i) => s?.done && i && !a[i - 1]?.done);
      if (isExt && (skipped(result.insSteps) || skipped(result.laborSteps))) return 'المراحل لازم تكون بالترتيب: وافق على المرحلة اللي قبلها كمان.';
      if (!isExt && result.name !== cur.name) await renameOpFolder(cur, result.name);
      await save(r.targetCol, result);
      const note = refused.length ? `اتوافق على ${picked.length} من ${changes.length}. اترفض: ${refused.map(c => c.label).join('، ')}` : '';
      await save('requests', { ...r, status: 'approved', note, reviewedAt: new Date().toISOString() });
      await trashUnused([...(cur[col] || []), ...(p[col] || [])].map(a => a.url), r.id);
      await addLog('اعتماد تعديل', `${r.summary}${note ? ' — ' + note : ''}`);
    });
}

/* ---------- النسخ الاحتياطي ---------- */
const BACKUP = [['ops', 'العمليات'], ['extracts', 'المستخلصات'], ['payments', 'الدفعات'], ['invoices', 'الفواتير وكشوف الحساب'], ['requests', 'الطلبات'], ['users', 'المستخدمين وصلاحياتهم'], ['log', 'سجل النشاط'], ['settings', 'النسب والإعدادات']];
const HOURS = Array.from({ length: 24 }, (_, h) => [h, `${h % 12 || 12} ${h < 12 ? 'ص' : 'م'}`]);
const WEEKDAYS = [[6, 'السبت'], [0, 'الأحد'], [1, 'الإثنين'], [2, 'الثلاثاء'], [3, 'الأربعاء'], [4, 'الخميس'], [5, 'الجمعة']];
const checks = (name, list, on) => `<div class="pick-grid">${list.map(([v, t]) => `<label class="pick"><input type="checkbox" name="${name}" value="${v}" ${(on || []).includes(v) ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>`;
const FREQ = [['off', 'مقفول'], ['daily', 'يومي'], ['weekly', 'أسبوعي'], ['monthly', 'شهري']];
const note = t => `<div class="text-xs text-secondary">${t}</div>`;
const backupView = () => {
  const c = db.autoBackup || {}, freq = c.freq || 'off', hours = c.hours || [22];
  const local = `<div class="flex flex-col gap-3">${note('اسم الملف فيه التاريخ ورقم النسخة في اليوم. «مع الملفات» بتنزل zip فيه البيانات وكل المرفقات، وممكن تاخد وقت.')}<div class="stack">${btn('export-files', '⬇️ تصدير مع الملفات', '', '')}${btn('export', 'البيانات بس')}</div></div>`;
  const auto = `<form id="auto-backup" class="flex flex-col gap-3">${note('بتتحفظ في فولدر «نسخ الميزانية» على الدرايف. كل ملف بيتنسخ مرة واحدة، ولو مفيش تعديل النسخة مش بتتكرر.')}
    ${S('freq', 'كل قد إيه', FREQ, freq)}
    <div data-freq="daily" class="flex flex-col gap-2"><div class="text-xs font-semibold">الساعات (كل ساعة تختارها = نسخة في اليوم)</div><div class="text-xs text-muted">الصبح</div>${checks('hours', HOURS.slice(0, 12), hours)}<div class="text-xs text-muted">بعد الضهر وبالليل</div>${checks('hours', HOURS.slice(12), hours)}</div>
    <div data-freq="weekly" class="flex flex-col gap-2"><div class="text-xs font-semibold">الأيام</div>${checks('weekdays', WEEKDAYS, c.weekdays || [4])}</div>
    <div data-freq="monthly">${F('days', 'أيام الشهر من 1 لـ 28 (مثلاً: 1, 15)', (c.days || [1]).join(', '))}</div>
    <div data-freq="weekly monthly">${S('hour', 'الساعة', HOURS, c.hour ?? 22)}</div>
    <div class="stack"><button class="btn">حفظ المواعيد</button>${btn('backup-now', 'اعمل نسخة دلوقتي')}</div></form>`;
  const restore = `<div class="flex flex-col gap-3">${note('اختار ملف النسخة (json أو zip). البيانات بترجع، وملفات النسخة دي بترجع لفولدراتها.')}<div class="stack"><label class="btn btn-o">📂 اختار ملف النسخة<input type="file" id="import-file" class="file-hidden" accept=".json,.zip,application/json,application/zip"></label></div></div>`;
  return head('النسخ الاحتياطي') + `<div class="max-w-3xl">${section('bk-local', '💻 نسخة على جهازك', '', local)}${section('bk-auto', '🔁 نسخ تلقائي على الدرايف', FREQ.find(x => x[0] === freq)?.[1] || '', auto)}${section('bk-restore', '♻️ استرجاع من ملف', '', restore)}${backupList()}</div>`;
};
/* النسخ المحفوظة على الدرايف */
let backups = null, loadingBackups = false;
async function loadBackups() {
  if (loadingBackups) return;
  loadingBackups = true;
  const out = await driveAction('listBackups');
  backups = out?.ok ? out.list : { error: true };
  loadingBackups = false;
  if (tab === 'backup') render();
}
function backupList() {
  if (backups === null) loadBackups();
  const rows = Array.isArray(backups) ? backups.map(x => `<button type="button" class="bg-low rounded p-2 text-right" data-act="open-backup" data-id="${esc(x.id)}"><b class="num">${esc(new Date(x.at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }))}</b><div class="text-xs text-muted">${esc(x.note || x.name)}</div></button>`).join('') || '<div class="text-muted">لسه مفيش نسخ.</div>'
    : backups?.error ? '<div class="text-error">ما قدرتش أجيب النسخ. اتأكد إن Apps Script متحدث.</div>' : '<div class="text-muted">بيحمّل…</div>';
  return section('backups', '🗂️ النسخ المحفوظة على الدرايف', Array.isArray(backups) ? backups.length : '', `<div class="flex flex-col gap-2">${rows}<div>${btn('reload-backups', 'تحديث القايمة')}</div></div>`);
}
const reloadBackups = () => { backups = null; if (tab === 'backup') render(); };
function sheet(title, body) {
  dlg.innerHTML = `<div class="p-5 flex flex-col gap-3"><h2 class="font-head text-lg font-semibold">${title}</h2>${body}</div>`;
  if (!dlg.open) dlg.showModal();
}
const plain = (act, text, cls = 'btn-o') => `<button type="button" class="btn ${cls}" data-do="${act}">${text}</button>`;
function onSheet(actions) {
  dlg.firstElementChild.addEventListener('click', async ev => {
    const b = ev.target.closest('[data-do]'); if (!b) return;
    if (b.dataset.do === 'close') return dlg.close();
    try { await actions[b.dataset.do](); } catch (e) { toast(e.message || 'حصل خطأ'); }
  });
}
function openBackup(id) {
  const item = backups.find(x => x.id === id);
  const read = async () => {
    progress('بيفتح النسخة…', 10, 95);
    const out = await driveAction('readBackup', { id });
    dlg.close();
    if (!out?.ok) return void toast('ما قدرتش أفتح النسخة.');
    return JSON.parse(out.content);
  };
  sheet(esc(item.name), `<div class="text-muted">${esc(item.note || '')}</div><div class="dlg-actions flex gap-2 flex-wrap">${plain('restore', 'رجّع', 'btn-t')}${plain('edit', 'تعديل')}${plain('del', 'حذف', 'btn-d')}${plain('close', 'إغلاق')}</div>`);
  onSheet({
    restore: async () => { dlg.close(); const b = await read(); if (b) restoreDialog(b, null); },
    edit: async () => { dlg.close(); const b = await read(); if (b) restoreDialog(b, null, id); },
    del: async () => {
      if (!await confirmBox('تمسح النسخة دي من الدرايف؟ الملفات اللي مش موجودة في أي نسخة تانية ولا على الموقع هتتمسح من نسخ الملفات.', 'مسح')) return;
      progress('بيمسح…', 10, 95);
      const out = await driveAction('deleteBackup', { id });
      dlg.close(); toast(out?.ok ? 'اتمسحت.' : 'ما اتمسحتش.'); await addLog('حذف نسخة', item.name); reloadBackups();
    }
  });
}
/* شجرة النسخة: كل حاجة تدخل جواها وتعلّم على اللي عايزه */
function tree(data, on) {
  const box = key => `<input type="checkbox" ${key ? `data-key="${esc(key)}"` : ''} ${on ? 'checked' : ''}>`;
  const leaf = (key, label) => `<div class="node"><label class="flex items-center gap-2 py-1">${box(key)}<span>${label}</span></label></div>`;
  const node = (key, label, kids) => kids.length ? `<div class="node flex items-start gap-2">${box(key)}<details class="flex-1"><summary class="cursor-pointer font-semibold py-1">${label}</summary><div class="pr-4 border-r border-line">${kids.join('')}</div></details></div>` : leaf(key, label);
  const group = (label, kids) => kids.length ? node('', `${label} (${kids.length})`, kids) : '';
  const ext = data.extracts || [], files = (x, list, kind) => (list || []).map(a => leaf(`${kind}:${x.id}:${a.url}`, '📎 ' + esc(a.title || a.name)));
  const opName = id => (data.ops || []).find(o => o.id === id)?.name || opById(id)?.name || '';
  const ops = (data.ops || []).map(o => {
    const list = ext.filter(e => e.opId === o.id).sort(g().extOrder).map(e => node('extracts:' + e.id, esc(safeExtLabel(e)) + ` — ${safeMoney(e.valueExclVat)}`, files(e, e.attachments, 'att')));
    return node('ops:' + o.id, esc(o.name), [group('مستندات العقد', files(o, o.docFiles, 'doc')), group('المستخلصات', list)].filter(Boolean));
  });
  const loose = ext.filter(e => !(data.ops || []).some(o => o.id === e.opId)).map(e => node('extracts:' + e.id, `${esc(opName(e.opId))} — ${esc(safeExtLabel(e))}`, files(e, e.attachments, 'att')));
  const inv = data.invoices || [];
  const money = [group('الدفعات', (data.payments || []).map(p => leaf('payments:' + p.id, `${esc(dmy(p.date))} — ${safeMoney(p.amount)} ${esc(opName(p.opId))}`))),
    group('الفواتير', inv.filter(i => i.type !== 'statement').map(i => leaf('invoices:' + i.id, `فاتورة ${esc(i.no)} — ${safeMoney(i.total)}`))),
    group('كشوف الحساب', inv.filter(i => i.type === 'statement').map(i => leaf('invoices:' + i.id, esc(i.no))))].filter(Boolean);
  return [group('العمليات', ops), group('مستخلصات من غير عملية', loose), money.length ? node('', 'الحسابات', money) : '',
    group('الطلبات', (data.requests || []).map(r => leaf('requests:' + r.id, esc(r.summary)))),
    group('المستخدمين', (data.users || []).map(u => leaf('users:' + u.id, esc(u.name)))),
    data.log?.length ? leaf('log', `سجل النشاط (${data.log.length})`) : '', data.rates || data.front ? leaf('settings', 'النسب والإعدادات') : ''].join('') || '<div class="text-muted">النسخة فاضية.</div>';
}
const pickedKeys = () => new Set($$('#tree input[data-key]:checked', dlg).map(c => c.dataset.key));
/* النسخة بعد ما نشيل اللي مش متعلّم عليه */
function filterData(data, keys) {
  const files = (x, list, kind) => (list || []).filter(a => keys.has(`${kind}:${x.id}:${a.url}`));
  const extracts = (data.extracts || []).map(e => ({ e, atts: files(e, e.attachments, 'att') })).filter(x => keys.has('extracts:' + x.e.id) || x.atts.length).map(x => ({ ...x.e, attachments: x.atts }));
  const ops = (data.ops || []).map(o => ({ o, docs: files(o, o.docFiles, 'doc') })).filter(x => keys.has('ops:' + x.o.id) || x.docs.length || extracts.some(e => e.opId === x.o.id)).map(x => ({ ...x.o, docFiles: x.docs }));
  const out = { ops, extracts };
  for (const k of ['payments', 'invoices', 'requests', 'users']) out[k] = (data[k] || []).filter(x => keys.has(k + ':' + x.id));
  out.log = keys.has('log') ? data.log : [];
  if (keys.has('settings')) for (const k of ['rates', 'front', 'logConfig']) if (data[k]) out[k] = data[k];
  return out;
}
/* رجوع حاجات معينة: اللي مش متعلّم عليه من الموجود على الموقع يفضل زي ما هو */
function mergePicked(data, original, keys) {
  const join = (now, add) => [...(now || []).filter(a => !add.some(b => b.url === a.url)), ...add];
  const one = (col, field, x) => {
    const cur = db[col].find(y => y.id === x.id), was = (original[col] || []).find(y => y.id === x.id)?.[field] || [];
    if (!cur) return x;
    if (keys.has(col + ':' + x.id)) return { ...x, [field]: join((cur[field] || []).filter(a => !was.some(b => b.url === a.url)), x[field]) };
    return x[field].length ? { ...cur, [field]: join(cur[field], x[field]) } : null;
  };
  return { ...data, ops: data.ops.map(o => one('ops', 'docFiles', o)).filter(Boolean), extracts: data.extracts.map(e => one('extracts', 'attachments', e)).filter(Boolean) };
}
async function applyData(data, zip, from = 0) {
  const cols = BACKUP.map(([k]) => k).filter(k => k !== 'settings' && Array.isArray(data[k]));
  const all = cols.flatMap(k => data[k].filter(x => x?.id).map(x => [k, x])), count = all.length;
  const upto = DEMO ? 100 : 60;
  for (const [n, [k, x]] of all.entries()) {
    progress(`بيرجّع البيانات ${n + 1} من ${count}…`, from + n / count * (upto - from));
    await save(k, x);
  }
  if (data.rates) await saveRates(data.rates);
  if (data.front) await save('settings', { ...data.front, id: 'front' });
  if (data.logConfig) { await save('logConfig', { ...data.logConfig, id: 'logConfig' }); db.logConfig = data.logConfig; }
  await addLog('استرجاع نسخة', `${count} سجل`);
  render();
  if (DEMO) { dlg.close(); return toast('النسخة رجعت.'); }
  await restoreFiles(data, zip);
}
/* الموقع يبقى زي النسخة بالظبط: ناخد نسخة من الحالي الأول، وبعدين نمسح الزيادة */
async function restoreExact(data, zip) {
  if (!await confirmBox('هيتمسح أي عملية أو مستخلص أو دفعة أو فاتورة أو طلب مش في النسخة. متأكد؟', 'امسح ورجّع')) return;
  progress('بياخد نسخة من الحالي الأول…', 0, 20);
  if (!DEMO && !(await driveAction('backupNow'))?.ok) { dlg.close(); return info('ما قدرتش آخد نسخة من الحالي، فما مسحتش حاجة.'); }
  progress('بيمسح اللي مش في النسخة…', 20, 30);
  const gone = [], goneOps = [];
  for (const col of ['extracts', 'payments', 'invoices', 'requests', 'ops']) {
    if (!Array.isArray(data[col])) continue;
    for (const x of [...db[col]]) if (!data[col].some(y => y.id === x.id)) { gone.push(...urlsOf(x), ...urlsOf(x.payload)); if (col === 'ops') goneOps.push(x); await remove(col, x.id); }
  }
  const keep = new Set([...(data.ops || []), ...(data.extracts || [])].flatMap(urlsOf));
  for (const url of new Set(gone)) if (url && !keep.has(url)) await trashFile(url);
  for (const o of goneOps) await folderAction('trashFolder', '', '', o.id);
  await applyData(data, zip, 30);
  reloadBackups(); /* نسخة الأمان تظهر في القايمة */
}
function restoreDialog(b, zip, editId) {
  const data = b.data, when = dmy(String(b.at).slice(0, 10));
  const isEmpty = !['ops', 'extracts', 'payments', 'invoices'].some(k => data[k]?.length);
  const radio = (v, t, on) => `<label class="flex items-start gap-2"><input type="radio" name="mode" value="${v}" ${on ? 'checked' : ''}><span>${t}</span></label>`;
  sheet(`${editId ? 'تعديل' : 'استرجاع'} نسخة ${esc(when)}`,
    (isEmpty ? '<div class="bg-warning text-on-warning rounded p-2">⚠️ النسخة دي فاضية: مفيهاش عمليات ولا حسابات.</div>' : '') +
    (editId ? '<div class="text-xs text-secondary">ادخل جوه كل حاجة، وشيل العلامة من اللي مش عايزه.</div>'
      : radio('merge', '<b>ضيف على الموجود</b>: اللي في النسخة يرجع، ومفيش حاجة تتمسح.', true) +
        radio('exact', `<b>${isEmpty ? 'رجّعه فاضي' : 'زي النسخة بالظبط'}</b>: أي حاجة مش فيها تتمسح.`) +
        radio('pick', '<b>أختار حاجات معينة</b>.')) +
    `<div id="tree" class="flex flex-col gap-1" ${editId ? '' : 'hidden'}>${tree(data, !!editId)}</div>` +
    (editId ? '<label class="fld">أو ارفع ملف json يحل محل النسخة دي<input type="file" id="replace-backup" accept=".json,application/json"></label>' : '') +
    `<div class="dlg-actions flex gap-2 flex-wrap">${editId ? plain('restore', 'رجّع المعلّم عليه', 'btn-t') + plain('keep', 'احفظ النسخة بالمعلّم بس') : plain('restore', 'رجّع', 'btn-t')}${plain('close', 'إلغاء')}</div>`);
  const box = dlg.firstElementChild;
  const write = async content => {
    progress('بيحفظ النسخة…', 10, 95);
    const out = await driveAction('writeBackup', { id: editId, content });
    dlg.close(); toast(out?.ok ? 'النسخة اتعدلت.' : 'ما اتعدلتش.'); reloadBackups();
  };
  box.addEventListener('change', async ev => {
    const el = ev.target;
    if (el.name === 'mode') $('#tree', box).hidden = el.value !== 'pick';
    else if (el.id === 'replace-backup' && el.files[0]) {
      const text = await el.files[0].text();
      let next; try { next = JSON.parse(text); } catch {}
      if (next?.app !== 'mizaniya' || !next.data) return toast('ده مش ملف نسخة من الميزانية.');
      if (await confirmBox('تبدّل النسخة بالملف ده؟', 'بدّل')) await write(text);
    } else if (el.type === 'checkbox') $$('input[type=checkbox]', el.closest('.node')).forEach(c => { c.checked = el.checked; });
  });
  const pickRestore = async () => {
    const keys = pickedKeys();
    if (!keys.size) return toast('علّم على حاجة الأول.');
    const part = mergePicked(filterData(data, keys), data, keys);
    await applyData(part, zip);
  };
  onSheet({
    restore: async () => {
      const mode = editId ? 'pick' : $('input[name=mode]:checked', box).value;
      if (mode === 'pick') return pickRestore();
      if (mode === 'exact') return restoreExact(data, zip);
      await applyData(data, zip);
    },
    keep: async () => {
      if (!await confirmBox('تشيل من النسخة كل اللي مش متعلّم عليه؟', 'احفظ')) return;
      const next = filterData(data, pickedKeys());
      await write(JSON.stringify({ ...b, data: next, files: undefined }));
    }
  });
}
function syncFreq() {
  const f = $('#auto-backup', view); if (!f) return;
  $$('[data-freq]', f).forEach(w => { w.hidden = !w.dataset.freq.split(' ').includes(f.elements.freq.value); });
}
async function saveAutoBackup(f) {
  const d = new FormData(f), freq = d.get('freq');
  const days = [...new Set(String(d.get('days')).split(/[^0-9]+/).map(Number).filter(n => n >= 1 && n <= 28))];
  const rec = { id: 'autoBackup', freq, hours: d.getAll('hours').map(Number), weekdays: d.getAll('weekdays').map(Number), days, hour: Number(d.get('hour')) };
  if ((freq === 'daily' && !rec.hours.length) || (freq === 'weekly' && !rec.weekdays.length) || (freq === 'monthly' && !days.length)) return toast('اختار الميعاد الأول.');
  await save('settings', rec); db.autoBackup = rec;
  if (freq !== 'off' && !DEMO && !(await driveAction('ensureTrigger'))?.ok) return info('المواعيد اتحفظت، بس التشغيل التلقائي ما اتفعلش. اتأكد إن Apps Script متحدث.');
  toast('اتحفظ.');
}
/* كل المرفقات اللي في البيانات، ومعاها مكانها في الدرايف */
const idOf = url => String(url || '').match(/[-\w]{25,}/)?.[0];
function fileRefs(data) {
  const refs = new Map(), ops = new Map((data.ops || []).map(o => [o.id, o]));
  const add = (a, folder, base, key) => { const id = idOf(a.url); if (id && !refs.has(id)) refs.set(id, { a, folder, base: a.title || base, key }); };
  const docs = o => (o.docFiles || []).forEach(a => add(a, [o.name], 'عقد', o.id));
  const ext = e => { const o = ops.get(e.opId); if (o) (e.attachments || []).forEach(a => add(a, [o.name, g().subFolder(a.kind)], fileBase_(a.kind, e), o.id)); };
  (data.ops || []).forEach(docs); (data.extracts || []).forEach(ext);
  (data.requests || []).filter(r => r.status === 'pending' && r.payload).forEach(r => { docs(r.payload); ext(r.payload); });
  return refs;
}
const toBytes = base64 => Uint8Array.from(atob(base64), c => c.charCodeAt(0));
const MIME = { pdf: 'application/pdf', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg' };
/* شريط تحميل: pct النسبة دلوقتي، و upto لو الخطوة على السيرفر فالشريط يمشي لوحده لحدها */
let creep = 0;
function progress(text, pct = 0, upto = pct) {
  if (!$('#busy', dlg)) dlg.innerHTML = '<div class="busy-box p-5 flex flex-col gap-3"><b id="busy"></b><progress id="busy-bar" max="100"></progress><div id="busy-pct" class="num text-2xl font-bold text-center"></div><div class="text-xs text-secondary text-center">متقفلش الصفحة.</div></div>';
  if (!dlg.open) dlg.showModal();
  $('#busy', dlg).textContent = text;
  const bar = $('#busy-bar', dlg), label = $('#busy-pct', dlg);
  let v = pct;
  const set = () => { bar.value = v; label.textContent = Math.floor(v) + '%'; };
  clearInterval(creep); set();
  if (upto > pct) creep = setInterval(() => { if (!bar.isConnected) return clearInterval(creep); v += (upto - v) * 0.04; set(); }, 400);
}
async function exportBackup(withFiles) {
  const picked = BACKUP.map(([k]) => k);
  const data = {};
  picked.forEach(k => { if (k === 'settings') { data.rates = db.rates; data.logConfig = db.logConfig; data.front = db.front; } else data[k] = db[k]; });
  const entries = [], files = []; let failed = 0;
  if (withFiles) {
    const refs = [...fileRefs(data)];
    for (const [n, [id, ref]] of refs.entries()) {
      progress(`بينزل الملف ${n + 1} من ${refs.length}…`, n / refs.length * 100, (n + 1) / refs.length * 100);
      const out = await driveAction('getFile', { id });
      if (!out?.ok) { failed++; continue; }
      const path = `files/${id}__${out.name.replace(/[\/\\]/g, '-')}`;
      entries.push({ name: path, data: toBytes(out.base64) }); files.push({ id, name: out.name, path, folder: ref.folder });
    }
    dlg.close();
  }
  const day = today(), n = db.backupCount?.day === day ? db.backupCount.n + 1 : 1;
  db.backupCount = { day, n }; await save('settings', { id: 'backupCount', day, n });
  const json = JSON.stringify({ app: 'mizaniya', at: new Date().toISOString(), data, ...(withFiles ? { files } : {}) }, null, 1);
  const blob = withFiles ? makeZip([{ name: 'data.json', data: new TextEncoder().encode(json) }, ...entries]) : new Blob([json], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `mizaniya-backup-${day}-${n}.${withFiles ? 'zip' : 'json'}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  /* كمان نسخة على الدرايف، عشان تظهر في القايمة */
  driveAction('backupNow').then(out => { if (out?.ok) reloadBackups(); });
  if (failed) await info(`النسخة نزلت، بس ${failed} ملف ما نزلوش. اتأكد من النت و Apps Script وجرب تاني.`);
}
/* يرجع ملفات النسخة: من المهملات أو نسخ الدرايف، واللي مش موجود يترفع من الـ zip */
async function restoreFiles(data, zip) {
  progress('البيانات رجعت. بيرجع الملفات…', 60, 92);
  const out = await driveAction('restoreFiles');
  if (!out?.ok) { dlg.close(); return info('البيانات رجعت، بس ملفات الدرايف ما رجعتش. اتأكد إن Apps Script متحدث، وجرب الاسترجاع تاني.'); }
  const links = new Map(Object.entries(out.map || {})), refs = fileRefs(data);
  let uploaded = 0, lost = 0;
  for (const id of out.missing || []) {
    if (!refs.has(id)) continue;
    const ref = refs.get(id), path = [...(zip?.keys() || [])].find(k => k.startsWith(`files/${id}__`));
    if (!path) { lost++; continue; }
    uploaded++;
    progress(`بيرفع من النسخة ملف ${uploaded}…`, 92 + Math.min(7, uploaded / (out.missing.length || 1) * 7));
    const name = path.slice(`files/${id}__`.length), file = new File([zip.get(path)], name, { type: MIME[name.split('.').pop().toLowerCase()] || 'application/pdf' });
    try { links.set(id, (await upload(file, { folder: ref.folder, base: ref.base, key: ref.key, was: id })).url); }
    catch { uploaded--; lost++; }
  }
  /* لو ملف رجع بلينك جديد، نكتبه مكان القديم */
  const swap = list => { let changed = false; (list || []).forEach(a => { const url = links.get(idOf(a.url)); if (url) { a.url = url; changed = true; } }); return changed; };
  for (const col of ['ops', 'extracts', 'requests']) for (const x of data[col] || []) {
    const hit = [x.docFiles, x.attachments, x.payload?.docFiles, x.payload?.attachments].map(swap).some(Boolean);
    if (hit) await save(col, x);
  }
  dlg.close();
  await info(`النسخة رجعت. من المهملات: ${out.restored} — من نسخ الدرايف: ${out.copied} — من الملف اللي على جهازك: ${uploaded}${lost ? ` — مش موجودين في أي مكان: ${lost}` : ''}`);
}
async function importBackup(file) {
  let b, zip = null;
  try {
    if (/\.zip$/i.test(file.name)) { zip = await readZip(file); b = JSON.parse(new TextDecoder().decode(zip.get('data.json'))); }
    else b = JSON.parse(await file.text());
  } catch { return toast('الملف مش سليم.'); }
  if (b?.app !== 'mizaniya' || !b.data) return toast('ده مش ملف نسخة من الميزانية.');
  restoreDialog(b, zip);
}

const usersView = () => head('المستخدمين والصلاحيات') + `<div class="mb-3">${btn('new-user', '+ إنشاء حساب', '', '')}</div><div class="card !p-0">${table(['الاسم', 'اسم الدخول', 'الوظيفة', 'الصلاحيات', ''], db.users.map(u => `<tr><td>${esc(u.name)} ${u.disabled ? '<span class="chip bg-warning">موقوف</span>' : ''}</td><td class="num">${esc(u.username)}</td><td>${esc(u.job)}</td><td>${PERMS.filter(([k]) => u.perms?.[k]).map(([, t]) => t).join('، ') || 'فرجة بس'}</td><td>${btn('edit-user', 'تعديل', u.id)}</td></tr>`), 'اضغط "إنشاء حساب".')}</div>`;

const ICONS = { ops: '📋', arch: '🗄️', acc: '💰', ins: '🛡️', log: '🕘', approvals: '✅', users: '👥', backup: '💾', 'my-reqs': '📨' };
function render() {
  $('#login').hidden = !!me; $('#app').hidden = !me;
  if (!me) { view.innerHTML = ''; return; }
  if (!TABS().some(([k]) => k === tab)) tab = 'ops';
  $('#who').innerHTML = `<b>${esc(me.name)}</b><div class="text-secondary">${me.owner ? 'المالك — كل الصلاحيات' : esc(me.job)}</div>`;
  $('#nav').innerHTML = TABS().map(([k, t]) => `<button class="nav ${k === tab ? 'on' : ''}" data-tab="${k}" title="${esc(t)}"><span class="ic">${ICONS[k]}</span><span class="lb">${t}</span></button>`).join('');
  view.innerHTML = { backup: backupView, ops: () => opsView(false), arch: () => opsView(true), acc: accView, ins: insView, log: logView, approvals: approvalsView, 'my-reqs': myRequestsView, users: usersView }[tab]();
  syncFreq();
}

const ask = m => confirmBox(m);
const setArchived = async (id, on) => { const o = opById(id); await save('ops', { ...o, archived: on }); await addLog(on ? 'أرشفة عملية' : 'رجوع من الأرشيف', o.name); toast(on ? 'اتنقلت للأرشيف.' : 'رجعت للعمليات.'); };
const ACTIONS = {
  pick: id => { opId = id; render(); },
  'new-op': () => opForm(), 'edit-op': id => opForm(opById(id)), rates: ratesForm,
  export: () => exportBackup(false), 'export-files': () => DEMO ? toast('في وضع التجربة مفيش درايف.') : exportBackup(true), alloc: editAlloc,
  'open-backup': openBackup, 'reload-backups': reloadBackups,
  'backup-now': async () => {
    if (DEMO) return toast('في وضع التجربة مفيش درايف.');
    toast('بيعمل النسخة…');
    const out = await driveAction('backupNow');
    if (!out?.ok) return toast('ما اتعملتش. اتأكد إن Apps Script متحدث.');
    reloadBackups();
    await info(`اتعملت: ${out.name} — الملفات: ${out.total} (جديد ${out.added}، اتشال من الموقع ${out.removed})${out.left ? ` — لسه ${out.left} هيتنسخوا المرة الجاية، دوس تاني` : ''}`);
  },
  'edit-req': id => {
    const r = db.requests.find(x => x.id === id);
    const revision = r.revision || r.status === 'approved';
    if (r.type === 'add_extract') { const op = opById(r.payload.opId); return op ? addExtractForm(op, r) : toast('العملية اتمسحت.'); }
    const live = revision ? opById(r.targetId) : null;
    if (revision && !live) return toast('العملية اتمسحت.');
    return opForm(live ? { ...r.payload, ...live } : r.payload, r);
  },
  'hide-req': id => hideReqs([id], true), 'hide-done': () => hideReqs(myRequests().filter(r => !r.hidden && r.status !== 'pending').map(r => r.id), true),
  'toggle-hidden': () => { showHidden = !showHidden; render(); },
  'unhide-picked': () => { const ids = $$('.hid-pick:checked', view).map(c => c.value); return ids.length ? hideReqs(ids, false) : toast('علّم على الطلبات الأول.'); },
  'unhide-all': () => hideReqs(myRequests().filter(r => r.hidden).map(r => r.id), false),
  'del-op': async id => {
    const o = opById(id), ext = db.extracts.filter(e => e.opId === id);
    if (ext.length) return info(`مينفعش تمسح "${o.name}" لأن عليها ${ext.length} مستخلص. امسح المستخلصات الأول، أو أرشفها.`);
    const why = blockers(['file:' + id]);
    if (db.payments.some(p => p.opId === id)) why.push('دفعات متسجلة على العملية (امسحها الأول)');
    if (why.length) return info(`مينفعش تمسح "${o.name}" لأن عليها: ${why.join(' ، ')}`);
    if (!await confirmBox(`تمسح "${o.name}"؟ ملفاتها هتروح سلة مهملات الدرايف.`, 'مسح')) return;
    await remove('ops', id); await trashUnused(urlsOf(o));
    await folderAction('trashFolder', sharedName(o) ? '' : o.name, '', id);
    await addLog('حذف عملية', o.name);
  },
  pack: id => packForm(opById(id)),
  'edit-pack': key => { const [o, k] = key.split('|'); packForm(opById(o), opById(o).packs.find(x => x.id === k)); },
  'del-pack': async key => {
    const [o, k] = key.split('|'), op = opById(o), pack = op.packs.find(x => x.id === k), inv = invoiced([k]);
    if (inv.length) return info(`الباكدج دي في فاتورة ${inv.map(i => i.no).join('، ')}. امسح الفاتورة الأول.`);
    if (!await ask(paidOn([k]) > 0 ? 'تفك الباكدج؟ الفلوس المدفوعة عليها هترجع رصيد مش متوزع.' : 'تفك الباكدج؟ كل مستخلص هيرجع بسعره.')) return;
    await save('ops', { ...op, packs: op.packs.filter(x => x.id !== k) });
    await addLog('فك باكدج', `${op.name} — ${packNames(pack, op)}`);
  },
  'follow-ext': id => followDialog(db.extracts.find(x => x.id === id)), 'op-files': id => { const o = opById(id); showDialog(esc(o.name), filesBlock('مستندات العقد', docsOf(o))); },
  'new-ext': id => addExtractForm(opById(id)),
  'edit-ext': id => editExtractForm(db.extracts.find(e => e.id === id)),
  'del-ext': async id => {
    const e = db.extracts.find(x => x.id === id), why = blockers([id]);
    if (packOfExt(e)) why.unshift('باكدج (فكها الأول)');
    if (why.length) return info(`مينفعش تمسح المستخلص لأن عليه: ${why.join(' ، ')}`);
    if (!await confirmBox('تمسح المستخلص ده؟ ملفاته هتروح سلة مهملات الدرايف.', 'مسح')) return;
    await remove('extracts', id); await trashUnused(urlsOf(e)); await addLog('حذف مستخلص', `${opById(e.opId)?.name} — ${safeExtLabel(e)}`);
  },
  pay: paymentForm, settle: settleCredit, invoice: () => invoiceForm(), statement: () => statementForm(),
  'edit-inv': id => { const i = db.invoices.find(x => x.id === id); return i.type === 'statement' ? statementForm(i) : invoiceForm(i); },
  archive: id => setArchived(id, true), unarchive: id => setArchived(id, false),
  'cancel-req': async id => { const r = db.requests.find(x => x.id === id); if (!await ask('تحذف الطلب ده من طلباتك؟')) return; await remove('requests', id); await addLog('حذف طلب', r.summary); await trashUnused(urlsOf(r.payload), id); },
  'del-pay': async id => { const p = db.payments.find(x => x.id === id); if (!await ask('تمسح الدفعة؟')) return; await remove('payments', id); await addLog('حذف دفعة', `${safeMoney(p.amount)} ج.م يوم ${dmy(p.date)}`); },
  'print-st': () => printStatement(scope === 'all' ? 'حساب مجمع' : (opById(scope)?.name || 'كشف حساب'), g().statement(db, scope, true)),
  'print-inv': id => printInvoice(db.invoices.find(i => i.id === id)),
  'toggle-inv': async id => { const i = db.invoices.find(x => x.id === id); await save('invoices', { ...i, visible: !i.visible }); await addLog('ظهور فاتورة', i.no); },
  'del-inv': async id => { if (!await ask('تمسح الفاتورة؟')) return; await remove('invoices', id); await addLog('حذف فاتورة', ''); },
  'new-user': () => userForm(), 'edit-user': id => userForm(db.users.find(u => u.id === id)),
  'log-access': logAccessForm,
  'log-check': () => { const all = $$('.log-pick', view), on = all.every(c => c.checked); all.forEach(c => { c.checked = !on; }); },
  'del-log-picked': async () => {
    const ids = $$('.log-pick:checked', view).map(c => c.value);
    if (!ids.length) return toast('علّم على الحاجات اللي عايز تمسحها.');
    if (!await ask(`تمسح ${ids.length} من السجل؟`)) return;
    for (const id of ids) await remove('log', id);
  },
  'approve-req': async id => {
    const r = (db.requests || []).find(x => x.id === id);
    if (!r) return;
    if (r.revision || r.type.startsWith('edit')) return reviewEdit(r);
    if (r.type === 'add_extract') { const op = opById(r.payload.opId); if (!op) return toast('العملية اتمسحت.'); return addExtractForm(op, r); }
    if (r.type === 'add_op') return opForm(r.payload, r);
  },
  'reject-req': async id => {
    const r = (db.requests || []).find(x => x.id === id);
    if (!r) return;
    /* رفض تعديل: الطلب الأصلي يفضل متوافق عليه */
    await save('requests', { ...r, status: r.revision ? 'approved' : 'rejected', note: r.revision ? 'التعديل الأخير اترفض.' : '', reviewedAt: new Date().toISOString() });
    if (r.type.startsWith('edit')) await trashUnused(urlsOf(r.payload), id);
    await addLog('رفض طلب', r.summary);
  }
};
view.addEventListener('click', async ev => { const b = ev.target.closest('[data-act]'); if (!b) return; try { await ACTIONS[b.dataset.act](b.dataset.id); } catch (e) { toast(e.code === 'permission-denied' ? 'مالكش صلاحية.' : e.message); } });
view.addEventListener('submit', async ev => { if (ev.target.id !== 'auto-backup') return; ev.preventDefault(); try { await saveAutoBackup(ev.target); } catch { toast('ما اتحفظش.'); } });
view.addEventListener('change', ev => {
  if (ev.target.name === 'freq') syncFreq();
  if (ev.target.id === 'scope') { scope = ev.target.value; render(); }
  if (ev.target.dataset.front) save('settings', { ...db.front, id: 'front', [ev.target.dataset.front]: ev.target.checked }).then(() => toast('اتحفظ.')).catch(() => toast('مالكش صلاحية.'));
  if (ev.target.id === 'import-file' && ev.target.files[0]) { importBackup(ev.target.files[0]); ev.target.value = ''; }
  if (ev.target.id === 'view-mode') { setViewMode(ev.target.value); render(); }
  if (ev.target.id === 'log-mode') { logMode = ev.target.value; logA = logB = ''; render(); }
  if (ev.target.id === 'log-a') { logA = ev.target.value; render(); }
  if (ev.target.id === 'log-b') { logB = ev.target.value; render(); }
});
const drawer = open => { $('#side').classList.toggle('open', open); $('#drawer').title = open ? 'اقفل القائمة' : 'افتح القائمة'; };
$('#drawer').onclick = () => drawer(!$('#side').classList.contains('open'));
$('#nav').addEventListener('click', ev => { const b = ev.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; drawer(false); render(); } });
$('#login-form').addEventListener('submit', async ev => { ev.preventDefault(); const f = ev.target; $('#login-err').textContent = ''; try { await login(f.user.value, f.pass.value); f.reset(); } catch { $('#login-err').textContent = 'اسم المستخدم أو كلمة المرور غلط.'; } });
$('#out').onclick = () => logout();
$('#pw').onclick = () => form('حسابي',
  (me.owner ? '' : F('username', 'اسم الدخول', me.username, 'text', 'required')) +
  F('old', 'كلمة السر الحالية (لو هتغيرها)', '', 'password') + F('pass', 'كلمة السر الجديدة', '', 'password', 'minlength="6"'),
  async d => {
    if (!me.owner) await changeUsername({ ...me, id: me.uid }, String(d.get('username')));
    if (d.get('pass')) await changePassword(d.get('pass'), d.get('old'));
    render();
  });
$('#demo').hidden = !DEMO;
let checked = false;
init({ change: () => {
  render();
  if (me?.owner && !checked) { checked = true; scriptIsNew().then(ok => { if (ok) return; const box = $('#err'); box.hidden = false; box.textContent = 'Apps Script المنشور لسه النسخة القديمة: ترتيب ومسح ملفات الدرايف مش هيشتغلوا غير لما تعمل Deploy لنسخة جديدة.'; }); }
}, needAuth: true });
