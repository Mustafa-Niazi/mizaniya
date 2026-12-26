import { init, db, DEMO, $, $$, esc, chip, empty, stat, table, head, attachLinks, driveUrl, ATTACH, printInvoice, printStatement } from './core.js';

let scope = 'all';
const view = $('#view');

/* ---------- دايلوج المرفقات ---------- */
const attDlg = document.createElement('dialog');
attDlg.className = 'p-0 rounded-lg max-w-4xl w-[94vw] backdrop:bg-black/60';
attDlg.innerHTML = `
  <div class="p-4 flex flex-col gap-3">
    <div class="flex items-center justify-between gap-2 border-b border-line pb-2">
      <b id="att-dlg-title">المرفقات</b>
      <button type="button" class="btn btn-o" data-att-close>إغلاق</button>
    </div>
    <div class="flex gap-2 flex-wrap items-center">
      <select id="att-dlg-sel" class="ctl !pl-8 flex-1 min-w-[220px]"></select>
      <a id="att-dlg-tab" class="btn btn-o" target="_blank" rel="noopener">فتح في تبويب</a>
    </div>
    <iframe id="att-dlg-frame" class="w-full h-[70vh] border border-line rounded"></iframe>
  </div>`;
document.body.appendChild(attDlg);

const attSel = $('#att-dlg-sel', attDlg);
const attFrame = $('#att-dlg-frame', attDlg);
const attTab = $('#att-dlg-tab', attDlg);
const attTitle = $('#att-dlg-title', attDlg);

function syncAttPreview() {
  const raw = attSel.value || '';
  attTab.href = raw || '#';
  const prev = raw.replace(/\/view.*$/, '/preview');
  attFrame.src = prev.startsWith('https://drive.google.com/') ? prev : raw;
}

function openAttDialog(e) {
  const list = e.attachments || [];
  if (!list.length) return;
  attTitle.textContent = `مرفقات — \${extLabel(e)}`;
  attSel.innerHTML = list
    .map((a, i) => `<option value="${esc(driveUrl(a))}">${i + 1}. ${esc(ATTACH[a.kind] \vert{}\vert{} 'مرفق')}: ${esc(a.name)}</option>`)
    .join('');
  syncAttPreview();
  if (!attDlg.open) attDlg.showModal();
}

function closeAttDialog() {
  attFrame.src = 'about:blank';
  if (attDlg.open) attDlg.close();
}

attSel.addEventListener('change', syncAttPreview);
$('[data-att-close]', attDlg).addEventListener('click', closeAttDialog);
attDlg.addEventListener('click', ev => { if (ev.target === attDlg) closeAttDialog(); });
attDlg.addEventListener('cancel', () => { attFrame.src = 'about:blank'; });

/* ---------- الشاشات ---------- */
function opCard(op) {
  const list = db.extracts.filter(e => e.opId === op.id);
  return `<div class="card flex items-center justify-between gap-3 mb-2">
    <div><div class="font-head text-base font-semibold">\${esc(op.name)} <span class="chip ${isArchived(op, db.extracts) ? 'bg-mid' : 'bg-success text-on-success'}">${isArchived(op, db.extracts) ? 'منتهية' : 'نشطة'}</span></div>
    <div class="text-muted">📍 \${esc(op.location)} — النسبة: ${esc(op.pct)}\% —${list.length} مستخلص</div></div>
    <a class="btn" href="#op/\${esc(op.id)}">تفاصيل ←</a></div>`;
}
function opView(op) {
  const list = db.extracts.filter(e => e.opId === op.id).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  let insDue = 0, labDue = 0, insPaid = 0, labPaid = 0;
  list.forEach(e => { const x = estimates(e, op, db.rates); insPaid += num(e.insPaid); labPaid += num(e.laborPaid);
    if (!stepDone(e.insSteps, 5)) insDue += x.ins; if (!stepDone(e.laborSteps, 2)) labDue += x.labor; });
  const steps = FILE_STEPS.map(([k, t]) => { const s = op.fileSteps?.[k]; return `<div>${s?.done ? '✅' : '⬜'} ${t} <span class="num text-muted">${esc(s?.date)}</span>${esc(s?.note)}</div>`; }).join('');
  return `<a class="btn btn-o mb-3" href="#ops">→ رجوع للعمليات</a>\${head(esc(op.name) + ' — ' + esc(op.location))}
  <div class="grid md:grid-cols-2 gap-3 mb-3">
    <div class="card"><b>أرقام الملفات</b><div>ملف التأمينات: <span class="num">\${esc(op.insNo || '—')}</span></div><div>رقم المكتب: <span class="num">\${esc(op.officeInsNo || '—')}</span></div><div>رقم العمالة: <span class="num">\${esc(op.laborNo || '—')}</span></div><div>سنة الملف: <span class="num">\${esc(op.fileYear || '—')}</span></div></div>
    <div class="card"><b>خطوات الملف</b>\${steps}</div></div>
  <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
    \${op.showUnpaidInFront ? stat('تأمينات لسه ما اتدفعتش (تقديري)', insDue) + stat('عمالة لسه ما اتدفعتش (تقديري)', labDue) : ''}
    \${op.showPaidInFront ? stat('تأمينات اندفعت', insPaid, 'text-secondary') + stat('عمالة اندفعت', labPaid, 'text-secondary') : ''}</div>
  <div class="card !p-0">\${table(['المستخلص', 'القيمة بدون ضريبة', 'شامل الضريبة', 'الحالة', 'أضافه', ''], list.map(e => { const x = estimates(e, op, db.rates); return `<tr><td>${esc(extLabel(e))}</td><td class="num">${money(x.excl)}</td><td class="num">${money(x.incl)}</td><td>${chip(extractStatus(e))}</td><td><b>${esc(e.createdByName || '—')}</b></td><td><a class="btn btn-o" href="#ext/${esc(e.id)}">تفاصيل</a></td></tr>`; }), 'لا توجد مستخلصات لهذه العملية.')}</div>`;
}
function stepsCard(title, names, steps) {
  return `<div class="card"><b>${title}</b>${names.map((n, i) => { const s = steps?.[i]; return `<div>${s?.done ? '✅' : '⬜'} ${i + 1}. ${n} <span class="num text-muted">${esc(s?.date)}</span> <span class="text-muted">${esc(s?.note)}</span></div>`; }).join('')}</div>`;
}
function extView(e, op) {
  const x = estimates(e, op, db.rates);
  const atts = e.attachments || [];
  const code = (t, v) => `<div class="card flex justify-between items-center"><div><div class="text-xs text-muted">\${t}</div><div class="num text-lg">${esc(v \vert{}\vert{} '—')}</div></div>${v ? `<button class="btn btn-o" data-copy="${esc(v)}">نسخ</button>` : ''}</div>`;
  return `<a class="btn btn-o mb-3" href="#op/${esc(op.id)}">→ رجوع للمستخلصات</a>${head(esc(op.name) + ' — ' + esc(extLabel(e)))}
  <div class="card mb-3">${chip(extractStatus(e))} أضافه: <b>${esc(e.createdByName || '—')}</b> <span class="num text-muted">\${esc((e.createdAt || '').slice(0, 10))}</span>
    <div class="text-muted">الفترة: ${esc(e.startDate \vert{}\vert{} '—')} ←${esc(e.endDate || '—')} | تاريخ العلم: ${esc(e.knownDate \vert{}\vert{} '—')}</div><div>${esc(e.notes)}</div></div>
  <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">${stat('قيمة المستخلص', x.excl)}${stat('شامل الضريبة', x.incl)}${stat('التأمينات (تقديري)', x.ins, 'text-primary')}${stat('العمالة (تقديري)', x.labor, 'text-secondary')}
    ${stat('تأمينات اندفعت', e.insPaid)}${stat('عمالة اندفعت', e.laborPaid)}</div>
  <div class="grid md:grid-cols-2 gap-3 mb-3">${code('رقم المستخلص في التأمينات', e.insCode)}${code('رقم المستخلص في العمالة', e.laborCode)}${stepsCard('التأمينات الاجتماعية', INS_STEPS, e.insSteps)}${stepsCard('العمالة غير المنتظمة', LAB_STEPS, e.laborSteps)}</div>
  <div class="card mb-3">شهادات الجهاز: \${e.cert?.done ? `✅ اتقدمت <span class="num">${esc(e.cert.date)}</span> ${esc(e.cert.note)}` : 'لسه'}</div>
  <div class="card flex items-center justify-between gap-2 flex-wrap">
    <div><b>المرفقات</b> <span class="text-muted">(${atts.length})</span></div>${atts.length ? `<button type="button" class="btn" data-open-att="${esc(e.id)}">عرض المرفقات (${atts.length})</button>` : '<span class="text-muted">لا توجد مرفقات.</span>'}
  </div>`;
}
function accView() {
  if (scope !== 'all' && !db.ops.some(o => o.id === scope)) scope = 'all';
  const s = statement(db, scope);
  const invoices = db.invoices.filter(i => i.visible && (scope === 'all' || i.items.some(x => x.opId === scope)));
  return head('كشف الحساب والفواتير') + `<div class="flex gap-2 mb-3 flex-wrap"><select id="scope" class="ctl !pl-8"><option value="all">كل العمليات</option>\${db.ops.map(o => `<option value="${esc(o.id)}" ${o.id === scope ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select><button class="btn" data-print="statement">🖨 طباعة الكشف</button></div>
  <div class="grid md:grid-cols-3 gap-3 mb-3">\${stat('إجمالي اللي خلص (المستحق)', s.due)}${stat('اللي اندفع', s.paid, 'text-secondary')}${stat(s.balance >= 0 ? 'الباقي ليا (عليهم)' : 'ليهم (مدفوع بالزيادة)', Math.abs(s.balance), 'text-primary')}</div>
  <div class="card !p-0 mb-3">\${table(['اسم / رقم الفاتورة', 'التاريخ', 'الإجمالي', ''], invoices.map(i => `<tr><td>${esc(i.no)}</td><td class="num">${esc(i.date)}</td><td class="num">${money(i.total)}</td><td><button class="btn btn-o" data-print="${esc(i.id)}">🖨 طباعة</button></td></tr>`), 'لا توجد فواتير ظاهرة.')}</div>
  <div class="card !p-0 mb-3">\${table(['العملية', 'البند', 'المستحق', 'اتدفع منه'], s.items.map(i => `<tr><td>${esc(i.opName)}</td><td>${esc(i.label)}</td><td class="num">${money(i.amount)}</td><td class="num">${money(i.paid)}</td></tr>`), 'لا توجد بنود منتهية بعد.')}</div>
  <div class="card !p-0">\${table(['التاريخ', 'ملاحظة', 'المبلغ'],
