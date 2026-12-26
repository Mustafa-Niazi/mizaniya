import { init, db, DEMO, me, can, canOp, $,$$, esc, uid, today, dmy, chip, empty, stat, table, head, attachLinks, ATTACH, save, remove, saveRates, addLog, login, logout, changePassword, createUser, upload, fetchFileBase64, printInvoice, printStatement } from './core.js';

const view = $('#view'), dlg = $('#dlg');
let tab = 'ops', opId = null, scope = 'all';
let logDay = '', logMonth = '', logYear = '';

const g = () => globalThis;
const fileStepsList = () => g().FILE_STEPS || [['docs', 'الورق معايا'], ['ins', 'اتقدم في التأمينات'], ['labor', 'اتقدم في العمالة'], ['opened', 'الملف اتفتح']];
const insStepsList = () => g().INS_STEPS || ['في الجهاز', 'خلص ومع المهندسة', 'معايا', 'اتقدم في التأمينات', 'اتحسب والدفع بان', 'خلص في التأمينات'];
const labStepsList = () => g().LAB_STEPS || ['اتقدم في العمالة غير المنتظمة', 'اتحسب والدفع بان', 'خلص في العمالة'];
const safeNum = v => (typeof g().num === 'function' ? g().num(v) : (parseFloat(v) || 0));
const safeExtLabel = e => (typeof g().extLabel === 'function' ? g().extLabel(e) : `${e?.num || ''} — ${e?.type || 'جاري'}`);
const safeIsArchived = (op, extracts) => (typeof g().isArchived === 'function' ? g().isArchived(op, extracts) : !!op?.archived);
const safeEstimates = (ext, op, rates) => (typeof g().estimates === 'function' ? g().estimates(ext, op, rates) : { excl: 0, incl: 0, ins: 0, labor: 0 });
const safeExtractStatus = e => (typeof g().extractStatus === 'function' ? g().extractStatus(e) : { text: '—', tone: 'info' });
const safeStatement = (d, s) => (typeof g().statement === 'function' ? g().statement(d, s) : { items: [], payments: [], due: 0, paid: 0, allocated: 0, bulkAllocated: 0, unallocated: 0, balance: 0 });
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
  ...(canViewLog() ? [['log', 'سجل النشاط']] : []),
  ...(me?.owner
    ? [['approvals', `طلبات الاعتماد (${pendingCount()})`], ['users', 'المستخدمين والصلاحيات']]
    : [['my-reqs', `طلباتي (${myRequests().filter(r => r.status === 'pending').length})`]])
];
const btn = (act, text, id = '', cls = 'btn-o') => `<button type="button" class="btn ${cls}" data-act="${act}" data-id="${esc(id)}">${text}</button>`;
const opById = id => db.ops.find(o => o.id === id);
const r2 = v => Math.round((safeNum(v) + Number.EPSILON) * 100) / 100;
const copyBtn = val => val ? `<button type="button" class="btn btn-o !py-0.5 !px-2 text-xs" data-copy="${esc(val)}">نسخ</button>` : '';

/* ---------- نافذة الإدخال ---------- */
const F = (name, label, value = '', type = 'text', extra = '') => `<label class="fld">${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const S = (name, label, options, value) => `<label class="fld">${label}<select name="${name}" class="!pl-8">${options.map(([v, t]) => `<option value="\${esc(v)}" ${v === value ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
const K = (name, label, on) => `<label class="flex items-center gap-2"><input type="checkbox" name="${name}" ${on ? 'checked' : ''}> ${label}</label>`;
function form(title, body, onSave, onOpen) {
  dlg.innerHTML = `<form class="p-5 flex flex-col gap-3 max-w-4xl"><h2 class="font-head text-lg font-semibold">${title}</h2>${body}<div class="err text-error"></div><div class="flex gap-2"><button class="btn">حفظ</button><button type="button" class="btn btn-o" data-close>إلغاء</button></div></form>`;
  const f = $('form', dlg);$('[data-close]', f).onclick = () => dlg.close();
  f.addEventListener('click', ev => {
    const c = ev.target.closest('[data-copy]');
    if (!c) return;
    navigator.clipboard?.writeText(c.dataset.copy);
    c.textContent = 'تم النسخ';
    setTimeout(() => { c.textContent = 'نسخ'; }, 1200);
  });
  f.onsubmit = async ev => {
    ev.preventDefault(); const b = $('button', f); b.disabled = true; $('.err', f).textContent = '';
    try { const msg = await onSave(new FormData(f), f); if (msg) \$('.err', f).textContent = msg; else dlg.close(); }
    catch (e) { \$('.err', f).textContent = e.code === 'permission-denied' ? 'مالكش صلاحية للعملية دي.' : (e.message || 'حصل خطأ'); }
    b.disabled = false;
  };
  onOpen?.(f);
  dlg.showModal();
}
const grid = html => `<div class="grid sm:grid-cols-3 gap-2.5">${html}</div>`;

async function submitApproval(type, targetCol, targetId, payload, summary) {
  const rec = { id: uid('req'), type, targetCol, targetId, payload, summary, status: 'pending', by: me.uid, byName: me.name, at: new Date().toISOString() };
  await save('requests', rec);
  await addLog('طلب اعتماد', `${summary} (${me.name})`);
  alert('تم إرسال التعديل كطلب موافقة للمالك.');
}

function stepRow(p, label, s = {}) {
  return `<div class="grid grid-cols-[1fr_auto] sm:grid-cols-[2fr_1fr_2fr] gap-2 items-center bg-low rounded p-2">${K(p + '_done', label, s?.done)}<input class="ctl" type="date" name="${p}_date" value="${esc(s?.date)}"><input class="ctl col-span-2 sm:col-span-1" name="${p}_note" placeholder="ملاحظة" value="${esc(s?.note)}"></div>`;
}
const readStep = (d, p) => ({ done: d.has(p + '_done'), date: d.get(p + '_date') || (d.has(p + '_done') ? today() : ''), note: String(d.get(p + '_note') || '').trim() });
const fileInputs = keys => keys.map(k => `<label class="fld">رفع ${ATTACH[k]} (PDF أو صورة)<input type="file" name="file_${k}" data-up-input="${k}" accept="application/pdf,image/*" multiple><span class="up-status text-xs mt-1 block" data-up="${k}"></span></label>`).join('');

function setUploadStatus(formEl, kind, text, state) {
  const el = formEl?.querySelector(`[data-up="${kind}"]`);
  if (!el) return;
  el.textContent = text;
  el.className = `up-status text-xs mt-1 block ${state === 'ok' ? 'text-success font-semibold' : state === 'err' ? 'text-error font-semibold' : 'text-secondary'}`;
}

function getDriveFileId(att) {
  const raw = att?.id || att?.fileId || att?.url || '';
  const m = String(raw).match(/[-\w]{25,}/);
  return m ? m[0] : '';
}

async function fetchExistingPdfBytes(att) {
  const fileId = getDriveFileId(att);
  if (!fileId) return null;
  const data = await fetchFileBase64(fileId);
  if (!data?.ok || !data.base64) return null;
  const bin = atob(data.base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function mergePdfWithExisting(existingList, newFiles, kindLabel) {
  const incoming = [...newFiles].filter(f => f && f.size);
  if (!incoming.length) return { file: null, replacedIds: [] };
  if (!window.PDFLib?.PDFDocument) return { file: incoming[0], replacedIds: [] };
  const allPdf = incoming.every(f => f.type === 'application/pdf' || /\.pdf\$/i.test(f.name));
  if (!allPdf) return { file: incoming[0], replacedIds: [] };
  const merged = await window.PDFLib.PDFDocument.create();
  const replacedIds = [];
  for (const oldAtt of existingList) {
    if (!/pdf/i.test(oldAtt.name || '') && !/pdf/i.test(oldAtt.mime || '')) continue;
    try {
      const oldBytes = await fetchExistingPdfBytes(oldAtt);
      if (!oldBytes) continue;
      const oldDoc = await window.PDFLib.PDFDocument.load(oldBytes);
      const pages = await merged.copyPages(oldDoc, oldDoc.getPageIndices());
      pages.forEach(p => merged.addPage(p));
      replacedIds.push(oldAtt.url || oldAtt.name);
    } catch {}
  }
  for (const f of incoming) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    const doc = await window.PDFLib.PDFDocument.load(bytes);
    const pages = await merged.copyPages(doc, doc.getPageIndices());
    pages.forEach(p => merged.addPage(p));
  }
  const outBytes = await merged.save();
  return { file: new File([outBytes], `${kindLabel || 'merged'}.pdf`, { type: 'application/pdf' }), replacedIds };
}

function bindInstantUploads(formEl, existingAttachments = []) {
  const staged = [], replacedIds = new Set();
  let uploading = 0;
  const saveBtn = \$('button.btn:not(.btn-o)', formEl);
  const sync = () => { if (!saveBtn) return; saveBtn.disabled = uploading > 0; saveBtn.textContent = uploading > 0 ? 'جاري رفع الملف...' : 'حفظ'; };

  let stagedListEl = formEl.querySelector('[data-staged-list]');
  if (!stagedListEl) {
    stagedListEl = document.createElement('div');
    stagedListEl.setAttribute('data-staged-list', '');
    stagedListEl.className = 'flex flex-col gap-1.5';
    const errEl = \$('.err', formEl);
    formEl.insertBefore(stagedListEl, errEl);
  }

  const renderStaged = () => {
    stagedListEl.innerHTML = staged.length
      ? `<div class="text-xs font-semibold text-secondary">المرفقات المرفوعة قبل الحفظ:</div>` +
        staged.map((a, idx) => `<div class="flex items-center justify-between gap-2 bg-low rounded px-2.5 py-1.5 text-xs">
          <span>📎 <b>${esc(ATTACH[a.kind] || a.kind)}</b>: ${esc(a.name)}</span>
          <button type="button" class="btn btn-o !py-0.5 !px-2 text-xs text-error" data-rm-staged="${idx}">إزالة</button>
        </div>`).join('')
      : '';
  };

  stagedListEl.addEventListener('click', ev => {
    const rm = ev.target.closest('[data-rm-staged]');
    if (!rm) return;
    const idx = Number(rm.dataset.rmStaged);
    if (!Number.isNaN(idx)) { staged.splice(idx, 1); renderStaged(); }
  });

  formEl.addEventListener('change', async ev => {
    const input = ev.target.closest('input[type="file"][data-up-input]');
    if (!input || !input.files?.length) return;
    const kind = input.dataset.upInput, rawFiles = [...input.files], kindLabel = ATTACH[kind] || kind;
    uploading++; sync();
    setUploadStatus(formEl, kind, `⏳ جاري دمج/رفع ${rawFiles.length} ملف...`, 'loading');
    try {
      const sameKindOld = existingAttachments.filter(a => a.kind === kind || (kind === 'insurance' && a.kind === 'ins'));
      const { file, replacedIds: rep } = await mergePdfWithExisting(sameKindOld, rawFiles, kindLabel);
      const url = await upload(file);
      for (let i = staged.length - 1; i >= 0; i--) if (staged[i].kind === kind) staged.splice(i, 1);
      rep.forEach(id => replacedIds.add(id));
      staged.push({ kind, name: file.name, url, by: me.name });
      renderStaged();
      setUploadStatus(formEl, kind, `✅ تم رفع: ${file.name}`, 'ok');
    } catch (e) { setUploadStatus(formEl, kind, `❌ ${e?.message || 'فشل الرفع'}`, 'err'); }
    finally { uploading = Math.max(0, uploading - 1); sync(); }
  });
  return { getStaged: () => staged, getReplacedIds: () => replacedIds, isUploading: () => uploading > 0 };
}

function opForm(op = {}) {
  const isOwner = !!me.owner;
  const mode = op.pricingMode || 'separate';
  const openedInitially = !!op.fileSteps?.opened?.done;
  const docsList = Array.isArray(op.docFiles) ? op.docFiles : [];
  const fSteps = fileStepsList();

  const copyBar = op.id ? `<div class="flex flex-wrap gap-3 text-sm bg-low rounded p-2">
    ${op.insNo ? `<span>تأميني: <b class="text-base">${esc(op.insNo)}</b>${copyBtn(op.insNo)}</span>
