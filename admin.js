import { init, db, DEMO, me, can, canOp, $, $$, esc, uid, today, chip, empty, stat, table, head, attachLinks, ATTACH, save, remove, saveRates, addLog, login, logout, changePassword, createUser, upload, printInvoice, printStatement } from './core.js';

const view = $('#view'), dlg = $('#dlg');
let tab = 'ops', opId = null, scope = 'all';
const TABS = () => [['ops', 'العمليات والمستخلصات'], ['acc', 'كشف الحساب والفواتير'], ...(me.owner ? [['users', 'المستخدمين والصلاحيات']] : []), ['log', 'سجل النشاط']];
const btn = (act, text, id = '', cls = 'btn-o') => `<button type="button" class="btn ${cls}" data-act="${act}" data-id="${esc(id)}">${text}</button>`;
const opById = id => db.ops.find(o => o.id === id);
const r2 = v => Math.round((num(v) + Number.EPSILON) * 100) / 100;

/* ---------- نافذة الإدخال ---------- */
const F = (name, label, value = '', type = 'text', extra = '') => `<label class="fld">${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const S = (name, label, options, value) => `<label class="fld">${label}<select name="${name}" class="!pl-8">${options.map(([v, t]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
const K = (name, label, on) => `<label class="flex items-center gap-2"><input type="checkbox" name="${name}" ${on ? 'checked' : ''}> ${label}</label>`;
function form(title, body, onSave, onOpen) {
  dlg.innerHTML = `<form class="p-5 flex flex-col gap-3"><h2 class="font-head text-lg font-semibold">${title}</h2>${body}<div class="err text-error"></div><div class="flex gap-2"><button class="btn">حفظ</button><button type="button" class="btn btn-o" data-close>إلغاء</button></div></form>`;
  const f = $('form', dlg);
  $('[data-close]', f).onclick = () => dlg.close();
  f.onsubmit = async ev => {
    ev.preventDefault(); const b = $('button', f); b.disabled = true; $('.err', f).textContent = '';
    try { const msg = await onSave(new FormData(f), f); if (msg) $('.err', f).textContent = msg; else dlg.close(); }
    catch (e) { $('.err', f).textContent = e.code === 'permission-denied' ? 'مالكش صلاحية للعملية دي.' : (e.message || 'حصل خطأ'); }
    b.disabled = false;
  };
  onOpen?.(f);
  dlg.showModal();
}
const grid = html => `<div class="grid sm:grid-cols-2 gap-3">${html}</div>`;

function opForm(op = {}) {
  const mode = op.pricingMode || 'separate';
  const openedInitially = !!op.fileSteps?.opened?.done;

  form(op.id ? 'تعديل العملية' : 'إضافة عملية',
    grid(
      F('name', 'اسم العملية', op.name, 'text', 'required') +
      F('location', 'المكان', op.location) +
      `<div id="file-meta-fields" class="contents">` +
        F('pct', 'نسبة العملية %', op.pct ?? 0, 'number', 'step="0.01" min="0"') +
        F('fileYear', 'سنة الملف', op.fileYear) +
        F('insNo', 'الرقم التأميني (ملف التأمينات)', op.insNo) +
        F('officeInsNo', 'الرقم التأميني بالمكتب', op.officeInsNo) +
        F('laborNo', 'رقم العملية في العمالة', op.laborNo) +
        S('pricingMode', 'نظام التسعير', [['separate', 'سعر تأمينات + سعر عمالة'], ['combined', 'سعر واحد شامل']], mode) +
      `</div>`
    ) +
    `<div id="pricing-fields"></div>` +
    `<div id="file-locked-note" class="text-xs text-secondary bg-low rounded p-2" ${openedInitially ? 'hidden' : ''}>الملف لسه متفتحش — النسب وأرقام الملفات والأسعار مخفية لحد ما تعلّم على «الملف اتفتح».</div>` +
    K('hasFileFee', 'فتح الملف عليه فلوس', op.hasFileFee !== false) +
    K('showPaid', 'إظهار المدفوع (تأمينات وعمالة) في الفرونت', op.showPaidInFront ?? true) +
    K('showUnpaid', 'إظهار غير المدفوع في الفرونت', op.showUnpaidInFront ?? true) +
    '<b>خطوات فتح الملف</b>' + FILE_STEPS.map(([k, t]) => stepRow('f_' + k, t, op.fileSteps?.[k])).join('') +
    F('notes', 'ملاحظات', op.notes),
    async d => {
      const g = n => String(d.get(n) || '').trim();
      const fileSteps = Object.fromEntries(FILE_STEPS.map(([k]) => [k, readStep(d, 'f_' + k)]));
      const isOpened = !!fileSteps.opened?.done;
      const pricingMode = g('pricingMode') === 'combined' ? 'combined' : 'separate';
      const baseOp = { ...op };
      delete baseOp.noFee;

      const rec = {
        ...baseOp,
        id: op.id || uid('op'),
        name: g('name'),
        location: g('location'),
        pct: isOpened ? num(g('pct')) : 0,
        fileYear: isOpened ? g('fileYear') : '',
        insNo: isOpened ? g('insNo') : '',
        officeInsNo: isOpened ? g('officeInsNo') : '',
        laborNo: isOpened ? g('laborNo') : '',
        pricingMode: isOpened ? pricingMode : 'separate',
        priceIns: isOpened && pricingMode === 'separate' ? num(g('priceIns')) : 0,
        priceLabor: isOpened && pricingMode === 'separate' ? num(g('priceLabor')) : 0,
        priceCombined: isOpened && pricingMode === 'combined' ? num(g('priceCombined')) : 0,
        hasFileFee: d.has('hasFileFee'),
        showPaidInFront: d.has('showPaid'),
        showUnpaidInFront: d.has('showUnpaid'),
        fileSteps,
        notes: g('notes')
      };

      await save('ops', rec);
      await addLog(op.id ? 'تعديل عملية' : 'إضافة عملية', rec.name);
      opId = rec.id;
      render();
    },
    f => {
      const metaBox = $('#file-meta-fields', f);
      const pricingBox = $('#pricing-fields', f);
      const lockedNote = $('#file-locked-note', f);
      const openedChk = f.elements.f_opened_done;
      const modeSel = f.elements.pricingMode;

      const syncVisibility = () => {
        const isOpened = !!openedChk?.checked;
        if (metaBox) metaBox.hidden = !isOpened;
        if (pricingBox) pricingBox.hidden = !isOpened;
        if (lockedNote) lockedNote.hidden = isOpened;

        if (!isOpened) {
          if (pricingBox) pricingBox.innerHTML = '';
          return;
        }
        const currentMode = modeSel?.value || mode;
        pricingBox.innerHTML = currentMode === 'combined'
          ? grid(F('priceCombined', 'السعر المجمع (شامل التأمينات والعمالة)', op.priceCombined, 'number', 'min="0" step="0.01"'))
          : grid(
              F('priceIns', 'سعر التأمينات (أتعابك)', op.priceIns, 'number', 'min="0" step="0.01"') +
              F('priceLabor', 'سعر العمالة (أتعابك)', op.priceLabor, 'number', 'min="0" step="0.01"')
            );
      };

      syncVisibility();
      openedChk?.addEventListener('change', syncVisibility);
      modeSel?.addEventListener('change', syncVisibility);
    }
  );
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
  const apiUrl = window.API_URL || window.MIZANIYA_API_URL || '';
  if (!fileId || !apiUrl) return null;
  const res = await fetch(`${apiUrl}?action=fileBase64&id=${encodeURIComponent(fileId)}`);
  if (!res.ok) return null;
  const data = await res.json();
  if (!data?.ok || !data.base64) return null;
  const bin = atob(data.base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function mergePdfWithExisting(existingList, newFiles, kindLabel) {
  const incoming = [...newFiles].filter(f => f && f.size);
  if (!incoming.length) return { file: null, replacedIds: [] };
  if (!window.PDFLib?.PDFDocument) {
    return { file: incoming[0], replacedIds: [] };
  }

  const allPdf = incoming.every(f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
  if (!allPdf) {
    return { file: incoming[0], replacedIds: [] };
  }

  const merged = await window.PDFLib.PDFDocument.create();
  const replacedIds = [];

  for (const oldAtt of existingList) {
    const isOldPdf = /pdf/i.test(oldAtt.name || '') || /pdf/i.test(oldAtt.mime || '');
    if (!isOldPdf) continue;
    try {
      const oldBytes = await fetchExistingPdfBytes(oldAtt);
      if (!oldBytes) continue;
      const oldDoc = await window.PDFLib.PDFDocument.load(oldBytes);
      const pages = await merged.copyPages(oldDoc, oldDoc.getPageIndices());
      pages.forEach(p => merged.addPage(p));
      replacedIds.push(oldAtt.url || oldAtt.name);
    } catch {
      // لو تعذر سحب القديم نكمل بدمج الملفات الجديدة
    }
  }

  for (const f of incoming) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    const doc = await window.PDFLib.PDFDocument.load(bytes);
    const pages = await merged.copyPages(doc, doc.getPageIndices());
    pages.forEach(p => merged.addPage(p));
  }

  const outBytes = await merged.save();
  const safeName = `${kindLabel || 'merged'}.pdf`;
  return {
    file: new File([outBytes], safeName, { type: 'application/pdf' }),
    replacedIds
  };
}

function bindInstantUploads(formEl, existingAttachments = []) {
  const staged = [];
  const replacedIds = new Set();
  let uploading = 0;
  const saveBtn = $('button.btn:not(.btn-o)', formEl);
  const sync = () => {
    if (!saveBtn) return;
    saveBtn.disabled = uploading > 0;
    saveBtn.textContent = uploading > 0 ? 'جاري رفع الملف...' : 'حفظ';
  };
  formEl.addEventListener('change', async ev => {
    const input = ev.target.closest('input[type="file"][data-up-input]');
    if (!input || !input.files?.length) return;
    const kind = input.dataset.upInput;
    const rawFiles = [...input.files];
    const kindLabel = ATTACH[kind] || kind;

    uploading++; sync();
    setUploadStatus(
      formEl,
      kind,
      rawFiles.length > 1
        ? `⏳ جاري دمج ورفع ${rawFiles.length} ملفات...`
        : `⏳ جاري دمج/رفع: ${rawFiles[0].name}...`,
      'loading'
    );
    try {
      const sameKindOld = existingAttachments.filter(a => a.kind === kind || (kind === 'insurance' && a.kind === 'ins'));
      const { file, replacedIds: rep } = await mergePdfWithExisting(sameKindOld, rawFiles, kindLabel);
      const url = await upload(file);

      for (let i = staged.length - 1; i >= 0; i--) {
        if (staged[i].kind === kind) staged.splice(i, 1);
      }
      rep.forEach(id => replacedIds.add(id));
      staged.push({ kind, name: file.name, url, by: me.name });

      setUploadStatus(
        formEl,
        kind,
        rep.length
          ? `✅ تم دمج القديم والجديد ورفع: ${file.name} (جاهز للحفظ)`
          : `✅ تم تحميل: ${file.name} (جاهز للحفظ)`,
        'ok'
      );
    } catch (e) {
      setUploadStatus(formEl, kind, `❌ فشل الرفع: ${e?.message || 'حصل خطأ'}`, 'err');
    } finally {
      uploading = Math.max(0, uploading - 1); sync();
    }
  });
  return {
    getStaged: () => staged,
    getReplacedIds: () => replacedIds,
    isUploading: () => uploading > 0
  };
}

function addExtractForm(op) {
  let uploader;
  form('إضافة مستخلص — ' + esc(op.name), grid(
    F('num', 'رقم / اسم المستخلص', '', 'text', 'required') + S('type', 'النوع', ['جاري', 'فروق أسعار', 'تعويضات', 'ختامي'].map(x => [x, x]), 'جاري') +
    F('value', 'القيمة', '', 'number', 'required min="0.01" step="0.01"') + S('mode', 'نوع القيمة', [['incl', 'شاملة الضريبة'], ['excl', 'غير شاملة الضريبة']], 'excl') +
    F('startDate', 'بداية الأعمال', '', 'date') + F('endDate', 'نهاية الأعمال', '', 'date') + F('knownDate', 'تاريخ العلم إن المستخلص خلص', '', 'date') + F('notes', 'ملاحظات')) +
    fileInputs(['extract']) + (me.owner ? K('noFee', 'مستخلص قديم / بدون أتعاب', false) : ''),
  async d => {
    if (uploader?.isUploading()) return 'استنى لحد ما يخلص رفع الملف.';
    const n = String(d.get('num')).trim(), type = d.get('type');
    if (db.extracts.some(e => e.opId === op.id && e.type === type && String(e.num).trim() === n)) return 'المستخلص ده متسجل قبل كده بنفس النوع.';
    const value = num(d.get('value'));
    const mode = d.get('mode') === 'incl' ? 'incl' : 'excl';
    const vatRate = num(db.rates.vat);
    const valueExclVat = mode === 'incl' ? r2(value / (1 + vatRate / 100)) : r2(value);
    const rec = { id: `${op.id}_${encodeURIComponent(type)}_${encodeURIComponent(n)}`, opId: op.id, num: n, type, valueMode: mode, valueExclVat,
      startDate: d.get('startDate'), endDate: d.get('endDate'), knownDate: d.get('knownDate'), notes: d.get('notes'), rates: db.rates, attachments: uploader?.getStaged() || [], createdBy: me.uid, createdByName: me.name, createdAt: new Date().toISOString() };
    if (me.owner) rec.noFee = d.has('noFee');
    await save('extracts', rec); await addLog('إضافة مستخلص', `${op.name} — ${extLabel(rec)} — ${money(rec.valueExclVat)}`);
  }, f => { uploader = bindInstantUploads(f, []); });
}

function editExtractForm(e) {
  const op = opById(e.opId), x = estimates(e, op, db.rates);
  const vatRate = num(e.rates?.vat ?? db.rates.vat);
  const isIncl = e.valueMode === 'incl';
  const shownValue = isIncl ? r2(num(e.valueExclVat) * (1 + vatRate / 100)) : r2(e.valueExclVat);
  const extra = [['ignore', 'تجاهل الزيادة'], ['next_extract', 'تسوية في أول مستخلص بعده'], ['specific_extract', 'تسوية في مستخلص معين'], ['extract', 'حساب المستخلص نفسه'], ['op_fee', 'خصم من أتعابي'], ['client_balance', 'خصم من دفعات / متبقي العملية']];
  const others = [['', '—'], ...db.extracts.filter(o => o.opId === e.opId && o.id !== e.id).map(o => [o.id, extLabel(o)])];
  const money_ = (k, label, est) => grid(F(k + 'Code', 'كود المستخلص', e[k + 'Code']) + F(k + 'Required', 'المبلغ المطلوب', e[k + 'Required'], 'number', 'step="0.01" min="0"') + F(k + 'Paid', `المدفوع (الحسبة ${money(est)})`, e[k + 'Paid'], 'number', 'step="0.01" min="0"') + S(k + 'Extra', 'لو المدفوع أكبر من الحسبة', extra, e[k + 'Extra'] || 'ignore') + S(k + 'Target', 'مستخلص التسوية', others, e[k + 'Target'] || '')).replace(/^/, `<b>${label}</b>`);
  let uploader;
  form('متابعة — ' + esc(extLabel(e)), grid(
    F('value', 'القيمة', shownValue, 'number', 'step="0.01" min="0.01" required') + S('mode', 'نوع القيمة', [['incl', 'شاملة الضريبة'], ['excl', 'غير شاملة الضريبة']], isIncl ? 'incl' : 'excl') + F('knownDate', 'تاريخ العلم', e.knownDate, 'date') + F('startDate', 'بداية الأعمال', e.startDate, 'date') + F('endDate', 'نهاية الأعمال', e.endDate, 'date')) + F('notes', 'ملاحظات', e.notes) + (me.owner ? K('noFee', 'بدون أتعاب', e.noFee) : '') +
    '<b>مسار التأمينات</b>' + INS_STEPS.map((t, i) => stepRow('i' + i, `${i + 1}. ${t}`, e.insSteps?.[i])).join('') + money_('ins', 'حساب التأمينات', x.ins) +
    '<b>مسار العمالة (بعد "خلص ومع المهندسة")</b>' + LAB_STEPS.map((t, i) => stepRow('l' + i, `${i + 1}. ${t}`, e.laborSteps?.[i])).join('') + money_('labor', 'حساب العمالة', x.labor) +
    '<b>شهادات الجهاز</b>' + stepRow('cert', 'اتقدمت الشهادات في الجهاز', e.cert) + '<b>المرفقات</b>' +
    (e.attachments || []).map((a, i) => K('del_' + i, `امسح: ${ATTACH[a.kind] || a.kind} — ${esc(a.name)}`, false)).join('') + fileInputs(['extract', 'insurance', 'labor']),
  async d => {
    if (uploader?.isUploading()) return 'استنى لحد ما يخلص رفع الملف.';
    const insSteps = INS_STEPS.map((_, i) => readStep(d, 'i' + i)), laborSteps = LAB_STEPS.map((_, i) => readStep(d, 'l' + i));
    const skipped = a => a.some((s, i) => s.done && i && !a[i - 1].done);
    if (skipped(insSteps) || skipped(laborSteps)) return 'المراحل لازم تكون بالترتيب.';
    if (laborSteps[0].done && !insSteps[1].done) return 'العمالة ما تبدأش قبل "خلص ومع المهندسة".';
    const rawVal = num(d.get('value'));
    const mode = d.get('mode') === 'incl' ? 'incl' : 'excl';
    const valueExclVat = mode === 'incl' ? r2(rawVal / (1 + vatRate / 100)) : r2(rawVal);
    const replaced = uploader?.getReplacedIds?.() || new Set();
    const keptOld = (e.attachments || []).filter((a, i) => !d.has('del_' + i) && !replaced.has(a.url || a.name));
    const rec = { ...e, valueMode: mode, valueExclVat, ...(me.owner ? { noFee: d.has('noFee') } : {}), insSteps, laborSteps, cert: readStep(d, 'cert'),
      attachments: [...keptOld, ...(uploader?.getStaged() || [])] };
    for (const k of ['knownDate', 'startDate', 'endDate', 'notes', 'insCode', 'insRequired', 'insPaid', 'insExtra', 'insTarget', 'laborCode', 'laborRequired', 'laborPaid', 'laborExtra', 'laborTarget']) rec[k] = d.get(k) || '';
    await save('extracts', rec); await addLog('تحديث مستخلص', `${op.name} — ${extLabel(rec)} — ${extractStatus(rec).text}`);
  }, f => { uploader = bindInstantUploads(f, e.attachments || []); });
}

function paymentForm() {
  const allOpen = statement(db, 'all').items.filter(i => i.remaining > 0.009);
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
      const amount = r2(num(d.get('amount')));
      const target = d.get('op');
      const eligible = allOpen.filter(i => target === 'bulk' || i.opId === target);
      const checkedIds = new Set(d.getAll('pick_item'));
      const chosen = eligible.filter(i => checkedIds.has(i.id));

      if (target === 'bulk' && eligible.length && !chosen.length) {
        return 'اختار عملية/بند واحد على الأقل من الدوائر.';
      }

      const pool = chosen.length ? chosen : eligible;
      const selectedTotal = r2(pool.reduce((s, i) => s + i.remaining, 0));
      const allocations = [];

      if (amount >= selectedTotal) {
        for (const i of pool) {
          if (i.remaining > 0.009) allocations.push({ itemId: i.id, amount: r2(i.remaining) });
        }
      } else {
        const diffOpId = d.get('diff_op') || pool[pool.length - 1]?.opId;
        const diffItem = pool.find(i => i.opId === diffOpId) || pool[pool.length - 1];
        const othersSum = r2(pool.reduce((s, i) => (i.id === diffItem.id ? s : s + i.remaining), 0));
        const forDiff = r2(Math.max(0, amount - othersSum));

        for (const i of pool) {
          if (i.id === diffItem.id) {
            if (forDiff > 0.009) allocations.push({ itemId: i.id, amount: forDiff });
          } else if (i.remaining > 0.009) {
            allocations.push({ itemId: i.id, amount: r2(i.remaining) });
          }
        }
      }

      await save('payments', {
        id: uid('pay'),
        opId: target,
        amount,
        date: d.get('date'),
        note: d.get('note') || (target === 'bulk' ? 'دفعة مجمعة' : 'دفعة محصّلة'),
        allocations
      });
      await addLog('تسجيل دفعة', `${money(amount)} ج.م`);
    },
    f => {
      const box = $('#pay-items-box', f);
      const diffBox = $('#pay-diff-box', f);
      const summary = $('#pay-summary', f);
      const opSel = f.elements.op;
      const amtInput = f.elements.amount;

      const renderItems = () => {
        const target = opSel.value;
        const eligible = allOpen.filter(i => target === 'bulk' || i.opId === target);
        if (!eligible.length) {
          box.innerHTML = '<div class="text-muted text-sm">مفيش شغل مفتوح (لم يُصفَّ) للعملية دي.</div>';
          syncDiffAndSummary();
          return;
        }
        box.innerHTML =
          `<div class="flex items-center justify-between gap-2"><b>الشغل اللي لسه متحاسبش عليه</b><button type="button" class="btn btn-o !py-1 !px-2 text-xs" data-pick-all>تحديد الكل</button></div>` +
          eligible.map(i => `
            <label class="flex items-center justify-between gap-2 bg-low rounded p-2 cursor-pointer">
              <span class="flex items-center gap-2">
                <input type="checkbox" name="pick_item" value="${esc(i.id)}" data-rem="${i.remaining}" data-op="${esc(i.opId)}" data-opname="${esc(i.opName)}" ${target !== 'bulk' ? 'checked' : ''}>
                <span><b>${esc(i.opName)}</b> — ${esc(i.label)}</span>
              </span>
              <span class="num text-secondary">باقي ${money(i.remaining)}</span>
            </label>
          `).join('');
        syncDiffAndSummary();
      };

      const syncDiffAndSummary = () => {
        const amt = r2(num(amtInput.value));
        const checks = [...box.querySelectorAll('input[name="pick_item"]:checked')];
        const selectedTotal = r2(checks.reduce((s, el) => s + num(el.dataset.rem), 0));

        const opsMap = new Map();
        checks.forEach(el => opsMap.set(el.dataset.op, el.dataset.opname));
        const pickedOps = [...opsMap.entries()];

        if (amt > 0 && checks.length && amt < selectedTotal) {
          const diff = r2(selectedTotal - amt);
          const prevRadio = diffBox.querySelector('input[name="diff_op"]:checked')?.value;
          const chosenRadio = opsMap.has(prevRadio) ? prevRadio : (pickedOps[pickedOps.length - 1]?.[0] || '');
          diffBox.hidden = false;
          diffBox.innerHTML =
            `<b class="text-xs">في فرق ليك ${money(diff)} ج.م — هيكون في أنهي عملية؟</b>` +
            pickedOps.map(([id, name]) => `
              <label class="flex items-center gap-2 text-xs cursor-pointer">
                <input type="radio" name="diff_op" value="${esc(id)}" ${id === chosenRadio ? 'checked' : ''}>
                <span>${esc(name)}</span>
              </label>
            `).join('');
        } else {
          diffBox.hidden = true;
          diffBox.innerHTML = '';
        }

        if (amt > 0 && checks.length && amt > selectedTotal) {
          const extra = r2(amt - selectedTotal);
          summary.innerHTML =
            `<span>المحصّل: <b>${money(amt)}</b></span>` +
            `<span>إجمالي المحدد: <b>${money(selectedTotal)}</b></span>` +
            `<span class="text-primary">رصيد زيادة محفوظ للتصفية: <b>${money(extra)}</b></span>`;
        } else {
          const diff = r2(selectedTotal - amt);
          summary.innerHTML =
            `<span>المحصّل: <b>${money(amt)}</b></span>` +
            `<span>إجمالي المحدد: <b>${money(selectedTotal)}</b></span>` +
            `<span>الفرق المتبقي: <b>${money(Math.max(0, diff))}</b></span>`;
        }
      };

      box.addEventListener('click', ev => {
        if (!ev.target.closest('[data-pick-all]')) return;
        const all = [...box.querySelectorAll('input[name="pick_item"]')];
        const allChecked = all.length && all.every(c => c.checked);
        all.forEach(c => { c.checked = !allChecked; });
        syncDiffAndSummary();
      });
      box.addEventListener('change', syncDiffAndSummary);
      diffBox.addEventListener('change', syncDiffAndSummary);
      amtInput.addEventListener('input', syncDiffAndSummary);
      opSel.addEventListener('change', renderItems);
      renderItems();
    }
  );
}

/* يصرف الرصيد الزيادة من دفعات سابقة على الشغل اللي خلص بعدها */
async function settleCredit() {
  const stAll = statement(db, 'all');
  const remMap = new Map(stAll.items.map(i => [i.id, i.remaining]));
  const open = stAll.items.filter(i => i.remaining > 0.009);
  let used = 0;
  const known = new Set(stAll.items.map(i => i.id));
  for (const p of db.payments.slice().sort((a, b) => a.date.localeCompare(b.date))) {
    let credit = r2(num(p.amount) - (p.allocations || []).filter(a => known.has(a.itemId)).reduce((s, a) => s + num(a.amount), 0));
    const added = [];
    for (const i of open) {
      const rem = remMap.get(i.id) || 0;
      if (credit <= 0.009 || rem <= 0.009 || (p.opId !== 'bulk' && p.opId !== i.opId)) continue;
      const take = r2(Math.min(credit, rem));
      added.push({ itemId: i.id, amount: take });
      remMap.set(i.id, r2(rem - take));
      credit = r2(credit - take);
      used = r2(used + take);
    }
    if (added.length) await save('payments', { ...p, allocations: [...(p.allocations || []), ...added] });
  }
  if (used) await addLog('تصفية من الرصيد', `${money(used)} ج.م`);
  alert(used ? `اتصفى ${money(used)} ج.م من الرصيد.` : 'مفيش رصيد زيادة أو مفيش بنود مفتوحة.');
}
function invoiceForm() {
  const billed = new Set(db.invoices.flatMap(i => i.items.map(x => x.id)));
  const items = statement(db, scope).items.filter(i => !billed.has(i.id));
  form('إصدار فاتورة', F('no', 'اسم / رقم الفاتورة', `INV-${new Date().getFullYear()}-${String(db.invoices.length + 1).padStart(3, '0')}`, 'text', 'required') + F('notes', 'ملاحظات') +
    (items.length ? items.map((i, n) => K('x' + n, `${esc(i.opName)} — ${esc(i.label)} — ${money(i.amount)}`, true)).join('') : '<div class="text-muted">مفيش بنود خلصانة لسه ما اتفوترتش.</div>') + K('visible', 'تظهر في الفرونت', true),
  async d => {
    const chosen = items.filter((_, n) => d.has('x' + n)).map(({ id, opId, opName, label, amount }) => ({ id, opId, opName, label, amount }));
    if (!chosen.length) return 'اختار بند واحد على الأقل.';
    const rec = { id: uid('inv'), no: d.get('no'), notes: d.get('notes'), date: today(), items: chosen, total: chosen.reduce((s, i) => s + i.amount, 0), visible: d.has('visible') };
    await save('invoices', rec); await addLog('إصدار فاتورة', `${rec.no} — ${money(rec.total)} ج.م`);
  });
}

const PERMS = [['addExtract', 'يضيف مستخلص'], ['edit', 'يعدل المستخلصات والمراحل'], ['manage', 'العمليات والدفعات والفواتير']];
function userForm(u) {
  const p = u?.perms || { addExtract: true };
  form(u ? 'صلاحيات ' + esc(u.name) : 'حساب جديد', grid(F('name', 'الاسم', u?.name, 'text', 'required') + F('job', 'الوظيفة', u?.job) +
    (u ? '' : F('username', 'اسم الدخول (إنجليزي، مثلاً samir)', '', 'text', 'required pattern="[A-Za-z0-9._]{3,}"') + F('pass', 'كلمة مرور مبدئية (6 حروف أو أكتر)', '', 'password', 'required minlength="6"'))) +
    '<b>الصلاحيات</b>' + PERMS.map(([k, t]) => K(k, t, p[k])).join('') + '<b>العمليات المتاحة (لو ما اخترتش حاجة = الكل)</b>' + db.ops.map(o => K('op_' + o.id, esc(o.name), p.ops?.includes(o.id))).join('') + (u ? K('disabled', 'إيقاف الحساب', u.disabled) : ''),
  async d => {
    const perms = { ...Object.fromEntries(PERMS.map(([k]) => [k, d.has(k)])), ops: db.ops.filter(o => d.has('op_' + o.id)).map(o => o.id) };
    if (u) await save('users', { ...u, name: d.get('name'), job: d.get('job'), perms, disabled: d.has('disabled') });
    else await createUser({ name: d.get('name'), job: d.get('job'), username: d.get('username'), pass: d.get('pass'), perms });
    await addLog(u ? 'تعديل صلاحيات' : 'إنشاء حساب', d.get('name'));
  });
}
const ratesForm = () => form('النسب (تنطبق على المستخلصات الجديدة)', grid(F('vat', 'ضريبة القيمة المضافة %', db.rates.vat, 'number', 'step="0.01"') + F('ins', 'نسبة التأمينات %', db.rates.ins, 'number', 'step="0.01"') + F('labor', 'نسبة العمالة %', db.rates.labor, 'number', 'step="0.01"') + F('laborAdd', 'المبلغ الثابت للعمالة', db.rates.laborAdd, 'number', 'step="0.01"') + F('round', 'تقريب العمالة لأقرب', db.rates.round, 'number', 'min="1"')),
  async d => { await saveRates(Object.fromEntries([...d].map(([k, v]) => [k, num(v)]))); await addLog('تعديل النسب', ''); });

/* ---------- الشاشات ---------- */
function opsView() {
  if (!opById(opId)) opId = db.ops.find(o => canOp(o.id))?.id || null;
  const ops = db.ops.filter(o => canOp(o.id)), op = opById(opId);
  const list = db.extracts.filter(e => e.opId === opId);
  return head('العمليات والمستخلصات') + `<div class="flex gap-2 flex-wrap mb-3">${can('manage') ? btn('new-op', '+ إضافة عملية', '', '') : ''}${me.owner ? btn('rates', 'تعديل النسب') : ''}</div>
  <div class="grid md:grid-cols-3 gap-2 mb-3">${ops.map(o => `<button class="card text-right ${o.id === opId ? '!border-primary !bg-mid' : ''}" data-act="pick" data-id="${esc(o.id)}"><b>${esc(o.name)}</b> ${isArchived(o, db.extracts) ? '<span class="chip bg-low">منتهية</span>' : ''}<div class="text-muted">${esc(o.location)} — ${esc(o.pct)}%</div></button>`).join('') || empty('لا توجد عمليات. المالك يضيف أول عملية.')}</div>
  ${op ? `<div class="flex gap-2 flex-wrap mb-2">${can('addExtract') ? btn('new-ext', '+ إضافة مستخلص', op.id, '') : ''}${can('manage') ? btn('edit-op', 'تعديل العملية', op.id) : ''}${me.owner ? btn('del-op', 'حذف العملية', op.id, 'btn-d') : ''}</div>
  <div class="card !p-0">${table(['المستخلص', 'بدون ضريبة', 'شامل الضريبة', 'التأمينات', 'العمالة', 'الحالة', 'أضافه', 'إجراء'], list.map(e => { const x = estimates(e, op, db.rates); return `<tr><td>${esc(extLabel(e))}<div>${attachLinks(e)}</div></td><td class="num">${money(x.excl)}</td><td class="num">${money(x.incl)}</td><td class="num">${money(x.ins)}</td><td class="num">${money(x.labor)}</td><td>${chip(extractStatus(e))}</td><td>${esc(e.createdByName)}</td><td class="whitespace-nowrap">${can('edit') ? btn('edit-ext', 'متابعة وتعديل', e.id) : ''} ${me.owner ? btn('del-ext', 'حذف', e.id, 'btn-d') : ''}</td></tr>`; }))}</div>` : ''}`;
}
function accView() {
  const s = statement(db, scope);
  const bulkNote = scope !== 'all' && s.bulkAllocated > 0
    ? `<div class="text-xs text-secondary mb-2">ملاحظة: تم خصم <b>${money(s.bulkAllocated)}</b> ج.م على بنود هذه العملية من دفعات مجمعة.</div>`
    : '';
  const extraNote = s.unallocated > 0.009
    ? `<div class="text-xs text-primary mb-3">يوجد رصيد زيادة <b>${money(s.unallocated)}</b> ج.م جاهز للتصفية من زرار «تصفية من الرصيد».</div>`
    : '';
  return head('كشف الحساب والفواتير') + `<div class="flex gap-2 flex-wrap mb-3"><select id="scope" class="ctl !pl-8"><option value="all">حساب مجمع للكل</option>${db.ops.map(o => `<option value="${esc(o.id)}" ${o.id === scope ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select>
    ${can('manage') ? btn('pay', 'تسجيل دفعة', '', 'btn-t') + btn('settle', 'تصفية من الرصيد') + btn('invoice', 'إصدار فاتورة', '', '') : ''}${btn('print-st', '🖨 طباعة الكشف')}</div>
  <div class="grid md:grid-cols-3 gap-3 mb-3">${stat('المستحق من اللي خلص', s.due)}${stat('اللي أخدته', s.paid, 'text-secondary')}${stat(s.balance >= 0 ? 'الباقي ليك' : 'مدفوع بالزيادة', Math.abs(s.balance), 'text-primary')}</div>
  ${bulkNote}${extraNote}
  <div class="card !p-0 mb-3">${table(['العملية', 'البند', 'المستحق', 'اتدفع', 'الباقي'], s.items.map(i => {
    const split = (i.directPaid || i.bulkPaid)
      ? `<div class="text-xs text-muted">مباشر: ${money(i.directPaid || 0)} / مجمّع: ${money(i.bulkPaid || 0)}</div>`
      : '';
    return `<tr><td>${esc(i.opName)}</td><td>${esc(i.label)}</td><td class="num">${money(i.amount)}</td><td class="num">${money(i.paid)}${split}</td><td class="num">${money(i.remaining)}</td></tr>`;
  }))}</div>
  <div class="card !p-0 mb-3">${table(['التاريخ', 'ملاحظة', 'المبلغ', ''], s.payments.map(p => `<tr><td class="num">${esc(p.date)}</td><td>${esc(p.note)}</td><td class="num">${money(p.amount)}</td><td>${can('manage') ? btn('del-pay', 'حذف', p.id, 'btn-d') : ''}</td></tr>`), 'لا توجد دفعات.')}</div>
  <div class="card !p-0">${table(['الفاتورة', 'التاريخ', 'الإجمالي', 'الفرونت', ''], db.invoices.map(i => `<tr><td>${esc(i.no)}</td><td class="num">${esc(i.date)}</td><td class="num">${money(i.total)}</td><td>${i.visible ? 'ظاهرة' : 'مخفية'}</td><td class="whitespace-nowrap">${btn('print-inv', '🖨 طباعة', i.id)} ${can('manage') ? btn('toggle-inv', i.visible ? 'إخفاء' : 'إظهار', i.id) + ' ' + btn('del-inv', 'حذف', i.id, 'btn-d') : ''}</td></tr>`), 'لا توجد فواتير.')}</div>`;
}
const usersView = () => head('المستخدمين والصلاحيات') + `<div class="mb-3">${btn('new-user', '+ إنشاء حساب', '', '')}</div><div class="card !p-0">${table(['الاسم', 'اسم الدخول', 'الوظيفة', 'الصلاحيات', ''], db.users.map(u => `<tr><td>${esc(u.name)} ${u.disabled ? '<span class="chip bg-warning">موقوف</span>' : ''}</td><td class="num">${esc(u.username)}</td><td>${esc(u.job)}</td><td>${PERMS.filter(([k]) => u.perms?.[k]).map(([, t]) => t).join('، ') || 'فرجة بس'}</td><td>${btn('edit-user', 'تعديل', u.id)}</td></tr>`), 'اضغط "إنشاء حساب" وضيف سمير ورامي وحازم.')}</div>`;
const logView = () => head('سجل النشاط') + `<div class="card !p-0">${table(['المستخدم', 'الإجراء', 'التفاصيل', 'الوقت'], db.log.slice(0, 500).map(l => `<tr><td>${esc(l.byName)}</td><td>${esc(l.action)}</td><td>${esc(l.target)}</td><td class="num">${esc(new Date(l.at).toLocaleString('en-GB'))}</td></tr>`))}</div>`;

function render() {
  $('#login').hidden = !!me; $('#app').hidden = !me;
  if (!me) { view.innerHTML = ''; return; }
  if (!TABS().some(([k]) => k === tab)) tab = 'ops';
  $('#who').innerHTML = `<b>${esc(me.name)}</b><div class="text-secondary">${me.owner ? 'المالك — كل الصلاحيات' : esc(me.job)}</div>`;
  $('#nav').innerHTML = TABS().map(([k, t]) => `<button class="nav ${k === tab ? 'on' : ''}" data-tab="${k}">${t}</button>`).join('');
  view.innerHTML = { ops: opsView, acc: accView, users: usersView, log: logView }[tab]();
}

const ask = m => confirm(m);
const ACTIONS = {
  pick: id => { opId = id; render(); },
  'new-op': () => opForm(), 'edit-op': id => opForm(opById(id)), rates: ratesForm,
  'del-op': async id => { const o = opById(id); if (!ask(`تمسح "${o.name}" وكل مستخلصاتها؟`)) return; for (const e of db.extracts.filter(e => e.opId === id)) await remove('extracts', e.id); await remove('ops', id); await addLog('حذف عملية', o.name); },
  'new-ext': id => addExtractForm(opById(id)),
  'edit-ext': id => editExtractForm(db.extracts.find(e => e.id === id)),
  'del-ext': async id => { const e = db.extracts.find(x => x.id === id); if (!ask('تمسح المستخلص ده؟')) return; await remove('extracts', id); await addLog('حذف مستخلص', `${opById(e.opId)?.name} — ${extLabel(e)}`); },
  pay: paymentForm, settle: settleCredit, invoice: invoiceForm,
  'del-pay': async id => { if (!ask('تمسح الدفعة؟')) return; await remove('payments', id); await addLog('حذف دفعة', ''); },
  'print-st': () => printStatement(scope, scope === 'all' ? 'حساب مجمع' : opById(scope).name),
  'print-inv': id => printInvoice(db.invoices.find(i => i.id === id)),
  'toggle-inv': async id => { const i = db.invoices.find(x => x.id === id); await save('invoices', { ...i, visible: !i.visible }); await addLog('ظهور فاتورة', i.no); },
  'del-inv': async id => { if (!ask('تمسح الفاتورة؟')) return; await remove('invoices', id); await addLog('حذف فاتورة', ''); },
  'new-user': () => userForm(), 'edit-user': id => userForm(db.users.find(u => u.id === id)),
};
view.addEventListener('click', async ev => { const b = ev.target.closest('[data-act]'); if (!b) return; try { await ACTIONS[b.dataset.act](b.dataset.id); } catch (e) { alert(e.code === 'permission-denied' ? 'مالكش صلاحية.' : e.message); } });
view.addEventListener('change', ev => { if (ev.target.id === 'scope') { scope = ev.target.value; render(); } });
$('#nav').addEventListener('click', ev => { const b = ev.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; render(); } });
$('#login-form').addEventListener('submit', async ev => { ev.preventDefault(); const f = ev.target; $('#login-err').textContent = ''; try { await login(f.user.value, f.pass.value); f.reset(); } catch { $('#login-err').textContent = 'اسم المستخدم أو كلمة المرور غلط.'; } });
$('#out').onclick = () => logout();
$('#pw').onclick = () => form('تغيير كلمة المرور', F('pass', 'كلمة المرور الجديدة', '', 'password', 'required minlength="6"'), async d => { await changePassword(d.get('pass')); });
$('#demo').hidden = !DEMO;
init({ change: render, needAuth: true });
