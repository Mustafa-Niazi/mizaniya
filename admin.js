import { init, db, DEMO, me, can, canOp, $, $$, esc, uid, today, dmy, chip, empty, stat, table, head, attachLinks, ATTACH, save, remove, saveRates, addLog, login, logout, changePassword, createUser, upload, fetchFileBase64, changeUsername, setUserPassword, printInvoice, printStatement } from './core.js';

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
  ...(me?.owner || me?.perms?.viewIns ? [['ins', 'كشف التأمينات']] : []),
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
const S = (name, label, options, value) => `<label class="fld">${label}<select name="${name}" class="!pl-8">${options.map(([v, t]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
const K = (name, label, on) => `<label class="flex items-center gap-2"><input type="checkbox" name="${name}" ${on ? 'checked' : ''}> ${label}</label>`;
function form(title, body, onSave, onOpen) {
  dlg.innerHTML = `<form class="p-5 flex flex-col gap-3 max-w-4xl"><h2 class="font-head text-lg font-semibold">${title}</h2>${body}<div class="err text-error"></div><div class="flex gap-2"><button class="btn">حفظ</button><button type="button" class="btn btn-o" data-close>إلغاء</button></div></form>`;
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
    try { const msg = await onSave(new FormData(f), f); if (msg) $('.err', f).textContent = msg; else dlg.close(); }
    catch (e) { $('.err', f).textContent = e.code === 'permission-denied' ? 'مالكش صلاحية للعملية دي.' : (e.message || 'حصل خطأ'); }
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
  alert('اتبعت طلب للمالك. هتلاقي حالته في «طلباتي».');
}

/* خانتين الأتعاب (للمالك بس) */
function feeFields(e, op) {
  const p = g().feeParts(e, op);
  const row = (k, box, part, label) => `<div class="grid grid-cols-2 gap-2 items-center bg-low rounded p-2">${K(box, label, part.on)}<input class="ctl" type="number" min="0" step="0.01" name="${k}" value="${esc(part.amount)}" placeholder="المبلغ"></div>`;
  return `<b>أتعابي على المستخلص ده</b>${row('feeIns', 'myIns', p.ins, 'تأمينات عليا')}${row('feeLab', 'myLab', p.lab, 'عمالة عليا')}`;
}
const readFees = d => ({ myIns: d.has('myIns'), feeIns: safeNum(d.get('feeIns')), myLab: d.has('myLab'), feeLab: safeNum(d.get('feeLab')), noFee: false });
/* تنبيه: زيادة لسه ما اتحددش تتسوى فين في نفس العملية */
function pendingNotice(op) {
  const lines = [];
  for (const [k, t] of [['ins', 'تأمينات'], ['labor', 'عمالة']]) g().settlement(op, db.extracts, db.rates, k).forEach(r => { if (r.pending) lines.push(`زيادة ${t} <b>${safeMoney(r.pending)}</b> من ${esc(r.label)} — ${r.waiting}`); });
  return lines.length ? `<div class="bg-warning text-on-warning rounded p-2">⚠️ ${lines.join('<br>')}</div>` : '';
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
  if (!window.PDFLib && (incoming.length > 1 || existingList.length)) await new Promise(ok => { const t = document.createElement('script'); t.src = 'https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js'; t.onload = t.onerror = ok; document.head.appendChild(t); });
  if (!window.PDFLib?.PDFDocument) return { file: incoming[0], replacedIds: [] };
  const allPdf = incoming.every(f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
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
  const staged = [...(formEl.initialStaged || [])], replacedIds = new Set();
  let uploading = 0;
  const saveBtn = $('button.btn:not(.btn-o)', formEl);
  const sync = () => { if (!saveBtn) return; saveBtn.disabled = uploading > 0; saveBtn.textContent = uploading > 0 ? 'جاري رفع الملف...' : 'حفظ'; };

  let stagedListEl = formEl.querySelector('[data-staged-list]');
  if (!stagedListEl) {
    stagedListEl = document.createElement('div');
    stagedListEl.setAttribute('data-staged-list', '');
    stagedListEl.className = 'flex flex-col gap-1.5';
    const errEl = $('.err', formEl);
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
  renderStaged();
  return { getStaged: () => staged, getReplacedIds: () => replacedIds, isUploading: () => uploading > 0 };
}

function opForm(op = {}, req = null) {
  const isOwner = !!me.owner;
  const isNew = !op.id || !!req;
  const openedInitially = !!op.fileSteps?.opened?.done;
  const docsList = Array.isArray(op.docFiles) ? op.docFiles : [];
  const fSteps = fileStepsList();

  const copyBar = op.id ? `<div class="flex flex-wrap gap-3 text-sm bg-low rounded p-2">
    ${op.insNo ? `<span>تأميني: <b class="text-base">${esc(op.insNo)}</b> ${copyBtn(op.insNo)}</span>` : ''}
    ${op.officeInsNo ? `<span>مكتب: <b class="text-base">${esc(op.officeInsNo)}</b> ${copyBtn(op.officeInsNo)}</span>` : ''}
    ${op.laborNo ? `<span>عمالة: <b class="text-base">${esc(op.laborNo)}</b> ${copyBtn(op.laborNo)}</span>` : ''}
    ${op.requestNo ? `<span>طلب: <b class="text-base">${esc(op.requestNo)}</b> ${copyBtn(op.requestNo)}</span>` : ''}
  </div>` : '';

  const ownerFields = isOwner ? `
    <div id="file-meta-fields" class="grid sm:grid-cols-3 gap-2.5">
      ${F('pct', 'نسبة العملية %', op.pct ?? 0, 'number', 'step="0.01" min="0"')}
      ${F('fileYear', 'سنة الملف', op.fileYear)}
      ${F('insNo', 'الرقم التأميني', op.insNo)}
      ${F('officeInsNo', 'رقم التأميني بالمكتب', op.officeInsNo)}
      ${F('laborNo', 'رقم العمالة', op.laborNo)}
      ${F('requestNo', 'رقم الطلب', op.requestNo)}
    </div>
    <div id="pricing-fields"></div>
    <div id="file-locked-note" class="text-xs text-secondary bg-low rounded p-2" ${openedInitially ? 'hidden' : ''}>الملف لسه متفتحش — النسب والأرقام والأسعار مخفية لحد ما تعلّم على «الملف اتفتح».</div>
    <div class="grid sm:grid-cols-3 gap-2">${K('hasFileFee', 'فتح الملف عليه فلوس', op.hasFileFee !== false)}${K('showPaid', 'إظهار المدفوع في الفرونت', op.showPaidInFront ?? true)}${K('showUnpaid', 'إظهار غير المدفوع في الفرونت', op.showUnpaidInFront ?? true)}</div>
    <b>خطوات فتح الملف</b>
    <div class="grid sm:grid-cols-2 gap-2">${fSteps.map(([k, t]) => stepRow('f_' + k, t, op.fileSteps?.[k])).join('')}</div>
  ` : `<div class="text-xs text-secondary bg-low rounded p-2">صلاحيتك في فتح العملية: الاسم والمكان والمستندات فقط (النسب والأسعار والخطوات يحددها المالك).</div>`;

  let docUploader;
  form(req ? 'طلب ' + esc(req.byName) + ' — إضافة عملية' : op.id ? 'تعديل العملية' : 'إضافة عملية',
    copyBar +
    grid(F('name', 'اسم العملية', op.name, 'text', 'required') + F('location', 'المكان', op.location) + F('fileNote', 'ملاحظات فتح الملف (تظهر في الفرونت)', op.fileNote || op.notes)) +
    ownerFields +
    `<b>مستندات الملف (إضافة عدة مستندات باسم مخصص)</b>
     <div id="doc-rows" class="flex flex-col gap-2"></div>
     <div class="flex gap-2 items-center flex-wrap">
       <input class="ctl" id="new-doc-title" placeholder="اسم المستند (مثال: عقد، تفويض، جواب)">
       <input type="file" id="new-doc-files" accept="application/pdf,image/*" multiple>
       <span class="text-xs text-secondary" id="doc-up-status"></span>
     </div>` +
    F('notes', 'ملاحظات داخلية', op.notes),
    async d => {
      if (docUploader?.isUploading()) return 'استنى لحد ما يخلص رفع المستندات.';
      const gVal = n => String(d.get(n) || '').trim();
      const fileSteps = isOwner ? Object.fromEntries(fSteps.map(([k]) => [k, readStep(d, 'f_' + k)])) : (op.fileSteps || {});
      if (isOwner && fileSteps.opened?.done && !fileSteps.ins?.done) return 'مينفعش يكون الملف اتفتح ولسا متقدمش في التأمينات.';
      const isOpened = !!fileSteps.opened?.done;
      const baseOp = { ...op }; delete baseOp.noFee;
      const keptDocs = docsList.filter((_, i) => !d.has('del_doc_' + i));
      const finalDocs = [...keptDocs, ...(docUploader?.getDocs() || [])];

      const rec = {
        ...baseOp,
        id: op.id || uid('op'),
        name: gVal('name'), location: gVal('location'), fileNote: gVal('fileNote'), docFiles: finalDocs,
        pct: isOwner ? (isOpened ? safeNum(gVal('pct')) : 0) : (op.pct ?? 0),
        fileYear: isOwner ? (isOpened ? gVal('fileYear') : '') : (op.fileYear || ''),
        insNo: isOwner ? (isOpened ? gVal('insNo') : '') : (op.insNo || ''),
        officeInsNo: isOwner ? (isOpened ? gVal('officeInsNo') : '') : (op.officeInsNo || ''),
        laborNo: isOwner ? (isOpened ? gVal('laborNo') : '') : (op.laborNo || ''),
        requestNo: isOwner ? (isOpened ? gVal('requestNo') : '') : (op.requestNo || ''),
        pricingMode: isOwner ? 'separate' : (op.pricingMode || 'separate'),
        priceIns: isOwner ? (isOpened ? safeNum(gVal('priceIns')) : 0) : (op.priceIns ?? 0),
        priceLabor: isOwner ? (isOpened ? safeNum(gVal('priceLabor')) : 0) : (op.priceLabor ?? 0),
        priceCombined: isOwner ? 0 : (op.priceCombined ?? 0),
        hasFileFee: isOwner ? d.has('hasFileFee') : (op.hasFileFee !== false),
        showPaidInFront: isOwner ? d.has('showPaid') : (op.showPaidInFront ?? true),
        showUnpaidInFront: isOwner ? d.has('showUnpaid') : (op.showUnpaidInFront ?? true),
        fileSteps, notes: gVal('notes')
      };

      if (!isOwner && !op.id) {
        await submitApproval('add_op', 'ops', rec.id, { ...rec, createdBy: me.uid, createdByName: me.name }, `إضافة عملية ${rec.name}`);
        return;
      }
      if (!isOwner && op.id && op.createdBy === 'owner') {
        await submitApproval('edit_op', 'ops', rec.id, rec, `تعديل عملية ${rec.name}`);
        return;
      }
      if (!rec.createdBy) rec.createdBy = isOwner ? 'owner' : me.uid;
      await save('ops', rec);
      if (req) await save('requests', { ...req, status: 'approved', reviewedAt: new Date().toISOString() });
      await addLog(req ? 'اعتماد طلب' : isNew ? 'إضافة عملية' : 'تعديل عملية', rec.name);
      opId = rec.id;
      render();
    },
    f => {
      const docsBox = $('#doc-rows', f), docTitle = $('#new-doc-title', f), docFiles = $('#new-doc-files', f), docStatus = $('#doc-up-status', f);
      const stagedDocs = []; let uploading = false;
      const renderDocs = () => {
        const all = [...docsList.map((a, i) => ({ ...a, _idx: i })), ...stagedDocs.map((a, j) => ({ ...a, _stagedIdx: j }))];
        docsBox.innerHTML = all.length
          ? all.map(a => `<div class="flex items-center justify-between gap-2 bg-low rounded p-2 text-xs">
              <span><b>${esc(a.title || a.name)}</b> — ${esc(a.name)}</span>
              ${a._idx !== undefined ? K('del_doc_' + a._idx, 'حذف', false) : `<button type="button" class="btn btn-o !py-0.5 !px-2 text-xs text-error" data-rm-doc="${a._stagedIdx}">إزالة</button>`}
            </div>`).join('')
          : '<div class="text-xs text-muted">لا توجد مستندات مضافة.</div>';
      };
      renderDocs();
      docsBox.addEventListener('click', ev => {
        const rm = ev.target.closest('[data-rm-doc]');
        if (!rm) return;
        const j = Number(rm.dataset.rmDoc);
        if (!Number.isNaN(j)) { stagedDocs.splice(j, 1); renderDocs(); }
      });
      docFiles?.addEventListener('change', async () => {
        const files = [...(docFiles.files || [])].filter(x => x && x.size);
        if (!files.length) return;
        uploading = true; docStatus.textContent = '⏳ جاري رفع المستندات...';
        try {
          for (const file of files) {
            const url = await upload(file);
            stagedDocs.push({ kind: 'doc', title: (docTitle?.value || '').trim() || file.name.replace(/\.[^.]+$/, ''), name: file.name, url, by: me.name });
          }
          renderDocs(); docStatus.textContent = `✅ تم رفع ${files.length} مستند`;
        } catch (e) { docStatus.textContent = `❌ ${e?.message || 'فشل الرفع'}`; }
        finally { uploading = false; }
      });
      docUploader = { getDocs: () => stagedDocs, isUploading: () => uploading };

      if (!isOwner) return;
      const metaBox = $('#file-meta-fields', f), pricingBox = $('#pricing-fields', f), lockedNote = $('#file-locked-note', f);
      const openedChk = f.elements.f_opened_done, insChk = f.elements.f_ins_done;
      const syncVisibility = () => {
        if (openedChk?.checked && insChk && !insChk.checked) openedChk.checked = false;
        const isOpened = !!openedChk?.checked;
        if (metaBox) metaBox.hidden = !isOpened;
        if (pricingBox) pricingBox.hidden = !isOpened;
        if (lockedNote) lockedNote.hidden = isOpened;
        if (!isOpened) { if (pricingBox) pricingBox.innerHTML = ''; return; }
        if (!pricingBox.innerHTML) pricingBox.innerHTML = grid(F('priceIns', 'سعر التأمينات (وفتح الملف)', op.pricingMode === 'combined' ? op.priceCombined : op.priceIns, 'number', 'min="0" step="0.01"') + F('priceLabor', 'سعر العمالة', op.priceLabor, 'number', 'min="0" step="0.01"'));
      };
      syncVisibility();
      openedChk?.addEventListener('change', syncVisibility);
      insChk?.addEventListener('change', syncVisibility);
    }
  );
}

function addExtractForm(op, req = null) {
  const isOwner = !!me.owner, p = req?.payload || {};
  let uploader;
  form((req ? 'طلب ' + esc(req.byName) : 'إضافة مستخلص') + ' — ' + esc(op.name),
    (isOwner ? pendingNotice(op) : '<div class="text-xs text-secondary bg-low rounded p-2">هيتبعت طلب للمالك، والمستخلص يظهر بعد الموافقة.</div>') +
    grid(
      F('num', 'رقم / اسم المستخلص', p.num || '', 'text', 'required') +
      S('type', 'النوع', ['جاري', 'فروق أسعار', 'تعويضات', 'ختامي'].map(x => [x, x]), p.type || 'جاري') +
      F('value', 'القيمة', p.valueExclVat ? (p.valueMode === 'incl' ? r2(p.valueExclVat * (1 + safeNum(db.rates.vat) / 100)) : p.valueExclVat) : '', 'number', 'required min="0.01" step="0.01"') +
      S('mode', 'نوع القيمة', [['incl', 'شاملة الضريبة'], ['excl', 'غير شاملة الضريبة']], p.valueMode || 'excl') +
      F('startDate', 'بداية الأعمال', p.startDate, 'date') +
      F('endDate', 'نهاية الأعمال', p.endDate, 'date') +
      F('knownDate', 'تاريخ العلم إن المستخلص خلص', p.knownDate, 'date') +
      (isOwner ? F('notes', 'ملاحظات', p.notes || '') : '')
    ) + fileInputs(['extract']) + (isOwner ? feeFields({}, op) : ''),
    async d => {
      if (uploader?.isUploading()) return 'استنى لحد ما يخلص رفع الملف.';
      const n = String(d.get('num')).trim(), type = d.get('type');
      const id = `${op.id}_${encodeURIComponent(type)}_${encodeURIComponent(n)}`;
      if (db.extracts.some(e => e.opId === op.id && e.type === type && String(e.num).trim() === n)) return 'المستخلص ده متسجل قبل كده بنفس النوع.';
      if (!isOwner && myRequests().some(r => r.status === 'pending' && r.targetId === id)) return 'فيه طلب للمستخلص ده لسه مستني الموافقة.';
      const value = safeNum(d.get('value'));
      const mode = d.get('mode') === 'incl' ? 'incl' : 'excl';
      const valueExclVat = mode === 'incl' ? r2(value / (1 + safeNum(db.rates.vat) / 100)) : r2(value);
      const rec = {
        id, opId: op.id, num: n, type, valueMode: mode, valueExclVat,
        startDate: d.get('startDate'), endDate: d.get('endDate'), knownDate: d.get('knownDate'),
        notes: isOwner ? d.get('notes') : '', rates: db.rates, attachments: uploader?.getStaged() || [],
        createdBy: req ? req.by : isOwner ? 'owner' : me.uid, createdByName: req ? req.byName : me.name, createdAt: req ? req.at : new Date().toISOString()
      };
      if (!isOwner) { await submitApproval('add_extract', 'extracts', id, rec, `مستخلص ${n} — ${op.name} — ${safeMoney(rec.valueExclVat)}`); return; }
      Object.assign(rec, readFees(d));
      await save('extracts', rec);
      if (req) await save('requests', { ...req, status: 'approved', reviewedAt: new Date().toISOString() });
      await addLog(req ? 'اعتماد طلب' : 'إضافة مستخلص', `${op.name} — ${safeExtLabel(rec)} — ${safeMoney(rec.valueExclVat)}`);
    },
    f => { f.initialStaged = p.attachments || []; uploader = bindInstantUploads(f, []); }
  );
}

function editExtractForm(e) {
  const op = opById(e.opId), x = safeEstimates(e, op, db.rates);
  const vatRate = safeNum(e.rates?.vat ?? db.rates.vat);
  const isIncl = e.valueMode === 'incl';
  const shownValue = isIncl ? r2(safeNum(e.valueExclVat) * (1 + vatRate / 100)) : r2(e.valueExclVat);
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
  ).replace(/^/, `<b>${label}</b>${settleNote(k)}`);

  const codeBar = (e.insCode || e.laborCode || e.insExtractNo) ? `<div class="flex flex-wrap gap-3 text-sm bg-low rounded p-2">
    ${e.insExtractNo ? `<span>رقم مستخلص التأمينات: <b class="text-base">${esc(e.insExtractNo)}</b> ${copyBtn(e.insExtractNo)}</span>` : ''}
    ${e.insCode ? `<span>كود التأمينات: <b class="text-base">${esc(e.insCode)}</b> ${copyBtn(e.insCode)}</span>` : ''}
    ${e.laborCode ? `<span>كود العمالة: <b class="text-base">${esc(e.laborCode)}</b> ${copyBtn(e.laborCode)}</span>` : ''}
  </div>` : '';

  const iSteps = insStepsList(), lSteps = labStepsList();
  let uploader;
  form('متابعة — ' + esc(safeExtLabel(e)),
    pendingNotice(op) + codeBar +
    grid(F('value', 'القيمة', shownValue, 'number', 'step="0.01" min="0.01" required') + S('mode', 'نوع القيمة', [['incl', 'شاملة الضريبة'], ['excl', 'غير شاملة الضريبة']], isIncl ? 'incl' : 'excl') + F('knownDate', 'تاريخ العلم', e.knownDate, 'date') + F('startDate', 'بداية الأعمال', e.startDate, 'date') + F('endDate', 'نهاية الأعمال', e.endDate, 'date')) +
    F('notes', 'ملاحظات', e.notes) + (me.owner ? feeFields(e, op) : '') +
    '<b>مسار التأمينات</b>' + iSteps.map((t, i) => stepRow('i' + i, `${i + 1}. ${t}`, e.insSteps?.[i])).join('') + money_('ins', 'حساب التأمينات', x.ins) +
    '<b>مسار العمالة</b>' + lSteps.map((t, i) => stepRow('l' + i, `${i + 1}. ${t}`, e.laborSteps?.[i])).join('') + money_('labor', 'حساب العمالة', x.labor) +
    '<b>شهادات الجهاز</b>' + stepRow('cert', 'اتقدمت الشهادات في الجهاز', e.cert) + '<b>المرفقات</b>' +
    (e.attachments || []).map((a, i) => K('del_' + i, `امسح: ${ATTACH[a.kind] || a.kind} — ${esc(a.name)}`, false)).join('') + fileInputs(['extract', 'insurance', 'labor']),
    async d => {
      if (uploader?.isUploading()) return 'استنى لحد ما يخلص رفع الملف.';
      const insSteps = iSteps.map((_, i) => readStep(d, 'i' + i)), laborSteps = lSteps.map((_, i) => readStep(d, 'l' + i));
      const skipped = a => a.some((s, i) => s.done && i && !a[i - 1].done);
      if (skipped(insSteps) || skipped(laborSteps)) return 'المراحل لازم تكون بالترتيب.';
      if (insSteps[5]?.done && !insSteps[3]?.done) return 'مينفعش التأمينات تخلص قبل التقديم (مرحلة 4).';
      if (laborSteps[0]?.done && !insSteps[1]?.done) return 'العمالة ما تبدأش قبل "خلص ومع المهندسة".';
      const rawVal = safeNum(d.get('value'));
      const mode = d.get('mode') === 'incl' ? 'incl' : 'excl';
      const valueExclVat = mode === 'incl' ? r2(rawVal / (1 + vatRate / 100)) : r2(rawVal);
      const replaced = uploader?.getReplacedIds?.() || new Set();
      const keptOld = (e.attachments || []).filter((a, i) => !d.has('del_' + i) && !replaced.has(a.url || a.name));
      const rec = { ...e, valueMode: mode, valueExclVat, ...(me.owner ? readFees(d) : {}), insExtractNo: d.get('insExtractNo') || '', insSteps, laborSteps, cert: readStep(d, 'cert'), attachments: [...keptOld, ...(uploader?.getStaged() || [])] };
      for (const k of ['knownDate', 'startDate', 'endDate', 'notes', 'insCode', 'insRequired', 'insPaid', 'insExtra', 'insTarget', 'laborCode', 'laborRequired', 'laborPaid', 'laborExtra', 'laborTarget']) rec[k] = d.get(k) || '';
      if (!me.owner && e.createdBy === 'owner') {
        await submitApproval('edit_extract', 'extracts', rec.id, rec, `تعديل ${safeExtLabel(rec)}`);
        return;
      }
      await save('extracts', rec);
      await addLog('تحديث مستخلص', `${op.name} — ${safeExtLabel(rec)} — ${safeExtractStatus(rec).text}`);
    },
    f => { uploader = bindInstantUploads(f, e.attachments || []); }
  );
}

function paymentForm() {
  const allOpen = safeStatement(db, 'all').items.filter(i => i.remaining > 0.009);
  const initialTarget = scope === 'all' ? 'bulk' : scope;

  form('تسجيل دفعة',
    grid(
      S('op', 'العملية', [['bulk', 'دفعة مجمعة'], ...db.ops.map(o => [o.id, o.name])], initialTarget) +
      F('amount', 'المبلغ المحصّل', '', 'number', 'required min="0.01" step="0.01"') +
      F('date', 'التاريخ', today(), 'date', 'required') +
      F('note', 'طريقة الدفع / ملاحظة')
    ) +
    `<div id="pay-items-box" class="flex flex-col gap-2"></div>` +
    `<div id="pay-diff-box" class="flex flex-col gap-1 bg-low rounded p-2" hidden></div>` +
    `<div id="pay-summary" class="text-xs bg-low rounded p-2 flex flex-wrap gap-3"></div>`,
    async d => {
      const amount = r2(safeNum(d.get('amount')));
      const target = d.get('op');
      const eligible = allOpen.filter(i => target === 'bulk' || i.opId === target);
      const checkedIds = new Set(d.getAll('pick_item'));
      const chosen = eligible.filter(i => checkedIds.has(i.id));
      if (target === 'bulk' && eligible.length && !chosen.length) return 'اختار عملية/بند واحد على الأقل.';
      const pool = chosen.length ? chosen : eligible;
      const selectedTotal = r2(pool.reduce((s, i) => s + i.remaining, 0));
      const allocations = [];
      if (amount >= selectedTotal) {
        for (const i of pool) if (i.remaining > 0.009) allocations.push({ itemId: i.id, amount: r2(i.remaining) });
      } else {
        let left = amount;
        const diffOpId = d.get('diff_op') || pool[pool.length - 1]?.opId;
        const diffItem = pool.find(i => i.opId === diffOpId) || pool[pool.length - 1];
        const nonDiff = pool.filter(i => i.id !== diffItem?.id);
        for (const i of nonDiff) {
          if (left <= 0.009) break;
          const take = r2(Math.min(left, i.remaining));
          if (take > 0.009) { allocations.push({ itemId: i.id, amount: take }); left = r2(left - take); }
        }
        if (diffItem && left > 0.009) {
          allocations.push({ itemId: diffItem.id, amount: r2(Math.min(left, diffItem.remaining)) });
        }
      }
      await save('payments', { id: uid('pay'), opId: target, amount, date: d.get('date'), note: d.get('note') || 'دفعة محصّلة', allocations });
      await addLog('تسجيل دفعة', `${safeMoney(amount)} ج.م`);
    },
    f => {
      const box = $('#pay-items-box', f), diffBox = $('#pay-diff-box', f), summary = $('#pay-summary', f);
      const opSel = f.elements.op, amtInput = f.elements.amount;
      const renderItems = () => {
        const target = opSel.value;
        const eligible = allOpen.filter(i => target === 'bulk' || i.opId === target);
        box.innerHTML = eligible.length
          ? `<div class="flex justify-between"><b>الشغل اللي لسه متحاسبش عليه</b><button type="button" class="btn btn-o !py-1 !px-2 text-xs" data-pick-all>تحديد الكل</button></div>` +
            eligible.map(i => `<label class="flex items-center justify-between gap-2 bg-low rounded p-2 cursor-pointer"><span class="flex items-center gap-2"><input type="checkbox" name="pick_item" value="${esc(i.id)}" data-rem="${i.remaining}" data-op="${esc(i.opId)}" data-opname="${esc(i.opName)}" ${target !== 'bulk' ? 'checked' : ''}><b>${esc(i.opName)}</b> — ${esc(i.label)}</span><span class="num text-secondary">باقي ${safeMoney(i.remaining)}</span></label>`).join('')
          : '<div class="text-muted text-sm">مفيش شغل مفتوح.</div>';
        sync();
      };
      const sync = () => {
        const amt = r2(safeNum(amtInput.value));
        const checks = [...box.querySelectorAll('input[name="pick_item"]:checked')];
        const selectedTotal = r2(checks.reduce((s, el) => s + safeNum(el.dataset.rem), 0));
        const opsMap = new Map(); checks.forEach(el => opsMap.set(el.dataset.op, el.dataset.opname));
        const pickedOps = [...opsMap.entries()];
        if (amt > 0 && checks.length && amt < selectedTotal) {
          const diff = r2(selectedTotal - amt);
          const prev = diffBox.querySelector('input[name="diff_op"]:checked')?.value;
          const chosen = opsMap.has(prev) ? prev : (pickedOps[pickedOps.length - 1]?.[0] || '');
          diffBox.hidden = false;
          diffBox.innerHTML = `<b class="text-xs">فرق ${safeMoney(diff)} ج.م — هيكون في أنهي عملية؟</b>` + pickedOps.map(([id, name]) => `<label class="flex items-center gap-2 text-xs"><input type="radio" name="diff_op" value="${esc(id)}" ${id === chosen ? 'checked' : ''}>${esc(name)}</label>`).join('');
        } else { diffBox.hidden = true; diffBox.innerHTML = ''; }
        const extra = amt > selectedTotal ? r2(amt - selectedTotal) : 0;
        summary.innerHTML = `<span>المحصّل: <b>${safeMoney(amt)}</b></span><span>المحدد: <b>${safeMoney(selectedTotal)}</b></span>` +
          (extra > 0 ? `<span class="text-primary">رصيد زيادة: <b>${safeMoney(extra)}</b></span>` : `<span>الفرق: <b>${safeMoney(Math.max(0, r2(selectedTotal - amt)))}</b></span>`);
      };
      box.addEventListener('click', ev => { if (!ev.target.closest('[data-pick-all]')) return; const all = [...box.querySelectorAll('input[name="pick_item"]')]; const on = all.every(c => c.checked); all.forEach(c => { c.checked = !on; }); sync(); });
      box.addEventListener('change', sync);
      diffBox.addEventListener('change', sync);
      amtInput.addEventListener('input', sync);
      opSel.addEventListener('change', renderItems);
      renderItems();
    }
  );
}

async function settleCredit() {
  const stAll = safeStatement(db, 'all');
  const remMap = new Map(stAll.items.map(i => [i.id, i.remaining]));
  const open = stAll.items.filter(i => i.remaining > 0.009);
  let used = 0;
  const known = new Set(stAll.items.map(i => i.id));
  for (const p of db.payments.slice().sort((a, b) => a.date.localeCompare(b.date))) {
    let credit = r2(safeNum(p.amount) - (p.allocations || []).filter(a => known.has(a.itemId)).reduce((s, a) => s + safeNum(a.amount), 0));
    const added = [];
    for (const i of open) {
      const rem = remMap.get(i.id) || 0;
      if (credit <= 0.009 || rem <= 0.009 || (p.opId !== 'bulk' && p.opId !== i.opId)) continue;
      const take = r2(Math.min(credit, rem));
      added.push({ itemId: i.id, amount: take }); remMap.set(i.id, r2(rem - take)); credit = r2(credit - take); used = r2(used + take);
    }
    if (added.length) await save('payments', { ...p, allocations: [...(p.allocations || []), ...added] });
  }
  if (used) await addLog('تصفية من الرصيد', `${safeMoney(used)} ج.م`);
  alert(used ? `اتصفى ${safeMoney(used)} ج.م من الرصيد.` : 'مفيش رصيد زيادة أو مفيش بنود مفتوحة.');
}

function invoiceForm() {
  const billed = new Set(db.invoices.flatMap(i => i.items.map(x => x.id)));
  const items = safeStatement(db, scope).items.filter(i => !billed.has(i.id));
  form('إصدار فاتورة', F('no', 'رقم الفاتورة', `INV-${new Date().getFullYear()}-${String(db.invoices.length + 1).padStart(3, '0')}`, 'text', 'required') + F('notes', 'ملاحظات') +
    (items.length ? items.map((i, n) => K('x' + n, `${esc(i.opName)} — ${esc(i.label)} — ${safeMoney(i.amount)}`, true)).join('') : '<div class="text-muted">مفيش بنود.</div>') + K('visible', 'ظاهرة في الفرونت', true),
    async d => {
      const chosen = items.filter((_, n) => d.has('x' + n)).map(({ id, opId, opName, label, amount }) => ({ id, opId, opName, label, amount }));
      if (!chosen.length) return 'اختار بند واحد على الأقل.';
      const rec = { id: uid('inv'), no: d.get('no'), notes: d.get('notes'), date: today(), items: chosen, total: chosen.reduce((s, i) => s + i.amount, 0), visible: d.has('visible') };
      await save('invoices', rec); await addLog('إصدار فاتورة', `${rec.no} — ${safeMoney(rec.total)} ج.م`);
    }
  );
}

const PERMS = [['addExtract', 'يضيف مستخلص'], ['addOp', 'يفتح عملية'], ['edit', 'يعدل المستخلصات والمراحل'], ['manage', 'العمليات والدفعات والفواتير'], ['viewIns', 'يشوف كشف التأمينات']];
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

/* ---------- الشاشات ---------- */
function opsView() {
  if (!opById(opId)) opId = db.ops.find(o => canOp(o.id))?.id || null;
  const ops = db.ops.filter(o => canOp(o.id)), op = opById(opId);
  const list = db.extracts.filter(e => e.opId === opId);
  return head('العمليات والمستخلصات') + `<div class="flex gap-2 flex-wrap mb-3">${(can('manage') || can('addOp')) ? btn('new-op', '+ إضافة عملية', '', '') : ''}${me.owner ? btn('rates', 'تعديل النسب') : ''}</div>
  <div class="grid md:grid-cols-3 gap-2 mb-3">${ops.map(o => `<button class="card text-right ${o.id === opId ? '!border-primary !bg-mid' : ''}" data-act="pick" data-id="${esc(o.id)}"><b>${esc(o.name)}</b> ${safeIsArchived(o, db.extracts) ? '<span class="chip bg-low">منتهية</span>' : ''}<div class="text-muted">${esc(o.location)} — ${esc(o.pct)}%</div></button>`).join('') || empty('لا توجد عمليات.')}</div>
  ${op ? `<div class="flex gap-2 flex-wrap mb-2">${can('addExtract') ? btn('new-ext', '+ إضافة مستخلص', op.id, '') : ''}${(can('manage') || can('edit')) ? btn('edit-op', 'تعديل العملية', op.id) : ''}${me.owner ? btn('del-op', 'حذف العملية', op.id, 'btn-d') : ''}</div>
  <div class="card !p-0">${table(['المستخلص', 'بدون ضريبة', 'شامل الضريبة', 'التأمينات', 'العمالة', 'الحالة', 'أضافه', 'إجراء'], list.map(e => { const x = safeEstimates(e, op, db.rates); return `<tr><td>${esc(safeExtLabel(e))}<div>${attachLinks(e)}</div></td><td class="num">${safeMoney(x.excl)}</td><td class="num">${safeMoney(x.incl)}</td><td class="num">${safeMoney(x.ins)}</td><td class="num">${safeMoney(x.labor)}</td><td>${chip(safeExtractStatus(e))}</td><td>${esc(e.createdByName)}</td><td class="whitespace-nowrap">${can('edit') ? btn('edit-ext', 'متابعة وتعديل', e.id) : ''} ${me.owner ? btn('del-ext', 'حذف', e.id, 'btn-d') : ''}</td></tr>`; }))}</div>` : ''}`;
}

function accView() {
  const s = safeStatement(db, scope);
  const bulkNote = scope !== 'all' && s.bulkAllocated > 0 ? `<div class="text-xs text-secondary mb-2">خصم مجمّع: <b>${safeMoney(s.bulkAllocated)}</b> ج.م.</div>` : '';
  const extraNote = s.unallocated > 0.009 ? `<div class="text-xs text-primary mb-2">رصيد زيادة جاهز للتصفية: <b>${safeMoney(s.unallocated)}</b> ج.م.</div>` : '';
  return head('كشف الحساب والفواتير') + `<div class="flex gap-2 flex-wrap mb-3"><select id="scope" class="ctl !pl-8"><option value="all">حساب مجمع للكل</option>${db.ops.map(o => `<option value="${esc(o.id)}" ${o.id === scope ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select>
    ${can('manage') ? btn('pay', 'تسجيل دفعة', '', 'btn-t') + btn('settle', 'تصفية من الرصيد') + btn('invoice', 'إصدار فاتورة', '', '') : ''}${btn('print-st', '🖨 طباعة الكشف')}</div>
  <div class="grid md:grid-cols-3 gap-3 mb-3">${stat('المستحق من اللي خلص', s.due)}${stat('اللي أخدته', s.paid, 'text-secondary')}${stat(s.balance >= 0 ? 'الباقي ليك' : 'مدفوع بالزيادة', Math.abs(s.balance), 'text-primary')}</div>
  ${bulkNote}${extraNote}
  <div class="card !p-0 mb-3">${table(['العملية', 'البند', 'المستحق', 'اتدفع', 'الباقي'], s.items.map(i => `<tr><td>${esc(i.opName)}</td><td>${esc(i.label)}</td><td class="num">${safeMoney(i.amount)}</td><td class="num">${safeMoney(i.paid)}${(i.directPaid || i.bulkPaid) ? `<div class="text-xs text-muted">مباشر: ${safeMoney(i.directPaid || 0)} / مجمّع: ${safeMoney(i.bulkPaid || 0)}</div>` : ''}</td><td class="num">${safeMoney(i.remaining)}</td></tr>`))}</div>
  <div class="card !p-0 mb-3">${table(['التاريخ', 'ملاحظة', 'المبلغ', ''], s.payments.map(p => `<tr><td class="num">${esc(dmy(p.date))}</td><td>${esc(p.note)}</td><td class="num">${safeMoney(p.amount)}</td><td>${can('manage') && !p.shared ? btn('del-pay', 'حذف', p.id, 'btn-d') : ''}</td></tr>`), 'لا توجد دفعات.')}</div>
  <div class="card !p-0">${table(['الفاتورة', 'التاريخ', 'الإجمالي', 'الفرونت', ''], db.invoices.map(i => `<tr><td>${esc(i.no)}</td><td class="num">${esc(dmy(i.date))}</td><td class="num">${safeMoney(i.total)}</td><td>${i.visible ? 'ظاهرة' : 'مخفية'}</td><td class="whitespace-nowrap">${btn('print-inv', '🖨 طباعة', i.id)} ${can('manage') ? btn('toggle-inv', i.visible ? 'إخفاء' : 'إظهار', i.id) + ' ' + btn('del-inv', 'حذف', i.id, 'btn-d') : ''}</td></tr>`), 'لا توجد فواتير.')}</div>`;
}

function insView() {
  const money_ = v => `<span class="num">${safeMoney(v)}</span>`;
  const block = (k, title) => {
    let total = 0, extra = 0;
    const cards = db.ops.filter(o => canOp(o.id)).map(op => {
      const rows = g().settlement(op, db.extracts, db.rates, k);
      if (!rows.length) return '';
      const paid = rows.reduce((t, r) => t + r.paid, 0); total += paid; extra += rows.reduce((t, r) => t + r.excess, 0);
      return `<div class="card !p-0 mb-3"><div class="p-3 font-head font-semibold">${esc(op.name)} — المدفوع: ${money_(paid)}</div>${table(['المستخلص', 'الحسبة', 'المطلوب بعد التسوية', 'المدفوع', 'الزيادة والتسوية'], rows.map(r => `<tr><td>${esc(r.label)}</td><td>${money_(r.est)}</td><td>${money_(r.required)}</td><td>${money_(r.paid)}</td><td>${r.excess ? '<span class="chip bg-warning text-on-warning">بزيادة</span> ' : ''}${esc(g().excessText(r)) || '—'}</td></tr>`))}</div>`;
    }).join('');
    return `<h2 class="font-head font-semibold my-3">${title}</h2><div class="grid md:grid-cols-2 gap-3 mb-3">${stat('إجمالي المدفوع', total, 'text-secondary')}${stat('إجمالي اللي دخل بزيادة', extra, 'text-primary')}</div>${cards || empty('لا توجد مستخلصات.')}`;
  };
  return head('كشف التأمينات') + block('ins', 'التأمينات') + block('labor', 'العمالة');
}

function logView() {
  const lc = db.logConfig || { mode: 'all', users: [] };
  const rows = db.log.filter(l => {
    if (!me.owner && lc.mode === 'selected' && !(lc.users || []).includes(l.by)) return false;
    const d = new Date(l.at);
    const y = String(d.getFullYear()), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
    if (logYear && y !== logYear) return false;
    if (logMonth && m !== logMonth) return false;
    if (logDay && day !== logDay) return false;
    return true;
  });
  return head('سجل النشاط') +
    `<div class="flex gap-2 flex-wrap mb-3 items-center">
      <input id="log-day" class="ctl w-24" placeholder="يوم (01)" value="${esc(logDay)}">
      <input id="log-month" class="ctl w-24" placeholder="شهر (12)" value="${esc(logMonth)}">
      <input id="log-year" class="ctl w-28" placeholder="سنة (2026)" value="${esc(logYear)}">
      ${me.owner ? btn('log-access', 'صلاحية السجل') + btn('del-log-filtered', 'حذف المعروض', '', 'btn-d') + btn('clear-log', 'حذف الكل', '', 'btn-d') : ''}
    </div>
    <div class="card !p-0">${table(['المستخدم', 'الإجراء', 'التفاصيل', 'الوقت', ...(me.owner ? [''] : [])], rows.slice(0, 500).map(l => `<tr><td>${esc(l.byName)}</td><td>${esc(l.action)}</td><td>${esc(l.target)}</td><td class="num">${esc(dmy(l.at.slice(0, 10)))} ${new Date(l.at).toLocaleTimeString('en-GB')}</td>${me.owner ? `<td>${btn('del-log', 'حذف', l.id, 'btn-d')}</td>` : ''}</tr>`))}</div>`;
}

function approvalsView() {
  const pending = (db.requests || []).filter(r => r.status === 'pending');
  return head('طلبات الاعتماد') + `<div class="card !p-0">${table(['المستخدم', 'الطلب', 'التاريخ', 'إجراء'], pending.map(r => `<tr><td>${esc(r.byName)}</td><td>${esc(r.summary)}</td><td class="num">${esc(dmy(r.at.slice(0, 10)))}</td><td class="whitespace-nowrap">${btn('approve-req', r.type.startsWith('add') ? 'مراجعة وموافقة' : 'موافقة', r.id, 'btn-t')} ${btn('reject-req', 'رفض', r.id, 'btn-d')}</td></tr>`), 'لا توجد طلبات معلقة.')}</div>`;
}

function myRequestsView() {
  const list = myRequests();
  const stChip = s => s === 'approved' ? chip({ text: 'تم الاعتماد', tone: 'success' }) : s === 'rejected' ? chip({ text: 'مرفوض', tone: 'error' }) : chip({ text: 'قيد الانتظار', tone: 'warning' });
  return head('طلباتي') + `<div class="card !p-0">${table(['الطلب', 'التاريخ', 'الحالة'], list.map(r => `<tr><td>${esc(r.summary)}</td><td class="num">${esc(dmy(r.at.slice(0, 10)))}</td><td>${stChip(r.status)}</td></tr>`), 'لا توجد طلبات.')}</div>`;
}

const usersView = () => head('المستخدمين والصلاحيات') + `<div class="mb-3">${btn('new-user', '+ إنشاء حساب', '', '')}</div><div class="card !p-0">${table(['الاسم', 'اسم الدخول', 'الوظيفة', 'الصلاحيات', ''], db.users.map(u => `<tr><td>${esc(u.name)} ${u.disabled ? '<span class="chip bg-warning">موقوف</span>' : ''}</td><td class="num">${esc(u.username)}</td><td>${esc(u.job)}</td><td>${PERMS.filter(([k]) => u.perms?.[k]).map(([, t]) => t).join('، ') || 'فرجة بس'}</td><td>${btn('edit-user', 'تعديل', u.id)}</td></tr>`), 'اضغط "إنشاء حساب".')}</div>`;

function render() {
  $('#login').hidden = !!me; $('#app').hidden = !me;
  if (!me) { view.innerHTML = ''; return; }
  if (!TABS().some(([k]) => k === tab)) tab = 'ops';
  $('#who').innerHTML = `<b>${esc(me.name)}</b><div class="text-secondary">${me.owner ? 'المالك — كل الصلاحيات' : esc(me.job)}</div>`;
  $('#nav').innerHTML = TABS().map(([k, t]) => `<button class="nav ${k === tab ? 'on' : ''}" data-tab="${k}">${t}</button>`).join('');
  view.innerHTML = { ops: opsView, acc: accView, ins: insView, log: logView, approvals: approvalsView, 'my-reqs': myRequestsView, users: usersView }[tab]();
}

const ask = m => confirm(m);
const ACTIONS = {
  pick: id => { opId = id; render(); },
  'new-op': () => opForm(), 'edit-op': id => opForm(opById(id)), rates: ratesForm,
  'del-op': async id => { const o = opById(id); if (!ask(`تمسح "${o.name}" وكل مستخلصاتها؟`)) return; for (const e of db.extracts.filter(e => e.opId === id)) await remove('extracts', e.id); await remove('ops', id); await addLog('حذف عملية', o.name); },
  'new-ext': id => addExtractForm(opById(id)),
  'edit-ext': id => editExtractForm(db.extracts.find(e => e.id === id)),
  'del-ext': async id => { const e = db.extracts.find(x => x.id === id); if (!ask('تمسح المستخلص ده؟')) return; await remove('extracts', id); await addLog('حذف مستخلص', `${opById(e.opId)?.name} — ${safeExtLabel(e)}`); },
  pay: paymentForm, settle: settleCredit, invoice: invoiceForm,
  'del-pay': async id => { if (!ask('تمسح الدفعة؟')) return; await remove('payments', id); await addLog('حذف دفعة', ''); },
  'print-st': () => printStatement(scope === 'all' ? 'حساب مجمع' : (opById(scope)?.name || 'كشف حساب'), safeStatement(db, scope)),
  'print-inv': id => printInvoice(db.invoices.find(i => i.id === id)),
  'toggle-inv': async id => { const i = db.invoices.find(x => x.id === id); await save('invoices', { ...i, visible: !i.visible }); await addLog('ظهور فاتورة', i.no); },
  'del-inv': async id => { if (!ask('تمسح الفاتورة؟')) return; await remove('invoices', id); await addLog('حذف فاتورة', ''); },
  'new-user': () => userForm(), 'edit-user': id => userForm(db.users.find(u => u.id === id)),
  'log-access': logAccessForm,
  'del-log': async id => { await remove('log', id); },
  'del-log-filtered': async () => {
    const lc = db.logConfig || { mode: 'all', users: [] };
    const rows = db.log.filter(l => {
      if (!me.owner && lc.mode === 'selected' && !(lc.users || []).includes(l.by)) return false;
      const d = new Date(l.at);
      if (logYear && String(d.getFullYear()) !== logYear) return false;
      if (logMonth && String(d.getMonth() + 1).padStart(2, '0') !== logMonth) return false;
      if (logDay && String(d.getDate()).padStart(2, '0') !== logDay) return false;
      return true;
    });
    if (!rows.length || !ask(`تمسح ${rows.length} سجل؟`)) return;
    for (const r of rows) await remove('log', r.id);
  },
  'clear-log': async () => { if (!ask('تمسح سجل النشاط بالكامل؟')) return; for (const r of db.log.slice()) await remove('log', r.id); },
  'approve-req': async id => {
    const r = (db.requests || []).find(x => x.id === id);
    if (!r) return;
    if (r.type === 'add_extract') { const op = opById(r.payload.opId); if (!op) return alert('العملية اتمسحت.'); return addExtractForm(op, r); }
    if (r.type === 'add_op') return opForm(r.payload, r);
    await save(r.targetCol, r.payload);
    await save('requests', { ...r, status: 'approved', reviewedAt: new Date().toISOString() });
    await addLog('اعتماد طلب', r.summary);
  },
  'reject-req': async id => {
    const r = (db.requests || []).find(x => x.id === id);
    if (!r) return;
    await save('requests', { ...r, status: 'rejected', reviewedAt: new Date().toISOString() });
    await addLog('رفض طلب', r.summary);
  }
};
view.addEventListener('click', async ev => { const b = ev.target.closest('[data-act]'); if (!b) return; try { await ACTIONS[b.dataset.act](b.dataset.id); } catch (e) { alert(e.code === 'permission-denied' ? 'مالكش صلاحية.' : e.message); } });
view.addEventListener('change', ev => {
  if (ev.target.id === 'scope') { scope = ev.target.value; render(); }
  if (ev.target.id === 'log-day') { logDay = ev.target.value.trim(); render(); }
  if (ev.target.id === 'log-month') { logMonth = ev.target.value.trim(); render(); }
  if (ev.target.id === 'log-year') { logYear = ev.target.value.trim(); render(); }
});
$('#nav').addEventListener('click', ev => { const b = ev.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; render(); } });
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
init({ change: render, needAuth: true });
