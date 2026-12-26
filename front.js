import { init, db, DEMO, $, $$, esc, chip, empty, stat, table, head, driveUrl, ATTACH, printInvoice, printStatement } from './core.js';

let scope = 'all';
const view = $('#view');

/* ---------- مرفقات المستخلص (3 details فقط + تطبيق rotations) ---------- */
function attachmentsDetails(e) {
  const list = e.attachments || [];
  const rotations = e.pageRotations || {};
  const mainKinds = [
    ['extract', 'المستخلص'],
    ['insurance', 'مخالصة التأمينات'],
    ['labor', 'مخالصة العمالة'],
  ];

  const sections = mainKinds.map(([kind, fallbackLabel]) => {
    const label = ATTACH[kind] || fallbackLabel;
    const items = list.filter(a => a.kind === kind);
    const savedDeg = Number(rotations[kind] || 0);

    if (!items.length) {
      return `
        <details class="border border-line rounded-lg p-3 mb-2">
          <summary class="cursor-pointer font-semibold">${esc(label)} (0)</summary>
          <div class="text-muted text-sm mt-2">لا توجد مرفقات.</div>
        </details>
      `;
    }

    const tabsLinks = items.map((a, i) =>
      `<a class="btn btn-o !py-1 !px-2 text-xs" href="${esc(driveUrl(a))}" target="_blank" rel="noopener">فتح ملف ${items.length > 1 ? i + 1 : ''} ↗</a>`
    ).join('');

    const mergedFrames = items.map(a => {
      const rawUrl = driveUrl(a);
      const prevUrl = rawUrl.replace(/\/view.*$/, '/preview');
      const canEmbed = prevUrl.startsWith('https://drive.google.com/');
      return canEmbed
        ? `<iframe class="w-full h-[35vh] min-h-[260px] border-0 block bg-white" loading="lazy" src="${esc(prevUrl)}"></iframe>`
        : `<div class="p-4 text-center text-muted text-sm">لا توجد معاينة مباشرة للملف (${esc(a.name || label)}).</div>`;
    }).join('');

    return `
      <details class="border border-line rounded-lg p-3 mb-2" ${kind === 'extract' ? 'open' : ''}>
        <summary class="cursor-pointer font-semibold">${esc(label)} (${items.length})</summary>
        <div class="att-viewer mt-3 border border-line rounded-lg overflow-hidden bg-low" data-deg="${savedDeg}" data-zoom="1">
          <div class="flex items-center justify-between gap-2 flex-wrap px-3 py-2 border-b border-line bg-surface">
            <div class="flex items-center gap-1 flex-wrap">
              <button type="button" class="btn btn-o !py-1 !px-2.5 text-xs" data-att-zoom="in" title="تكبير">+</button>
              <button type="button" class="btn btn-o !py-1 !px-2.5 text-xs" data-att-zoom="out" title="تصغير">-</button>
              <button type="button" class="btn btn-o !py-1 !px-2.5 text-xs" data-att-rot="90" title="تدوير 90 درجة">↻ دوران</button>
              <button type="button" class="btn btn-o !py-1 !px-2.5 text-xs" data-att-reset>إعادة ضبط</button>
            </div>
            <div class="flex items-center gap-1 flex-wrap">${tabsLinks}</div>
          </div>
          <div class="att-stage overflow-auto h-[38vh] min-h-[280px] bg-black/5 p-2">
            <div class="att-doc origin-center transition-transform duration-200 flex flex-col gap-2" style="transform: scale(1) rotate(${savedDeg}deg);">
              ${mergedFrames}
            </div>
          </div>
        </div>
      </details>
    `;
  }).join('');

  return `<div class="mt-3">${sections}</div>`;
}

/* ---------- الشاشات ---------- */
function opCard(op) {
  const list = db.extracts.filter(e => e.opId === op.id);
  return `<div class="card flex items-center justify-between gap-3 mb-2">
    <div><div class="font-head text-base font-semibold">${esc(op.name)} <span class="chip ${isArchived(op, db.extracts) ? 'bg-mid' : 'bg-success text-on-success'}">${isArchived(op, db.extracts) ? 'منتهية' : 'نشطة'}</span></div>
    <div class="text-muted">📍 ${esc(op.location)} — النسبة: ${esc(op.pct)}% — ${list.length} مستخلص</div></div>
    <a class="btn" href="#op/${esc(op.id)}">تفاصيل ←</a></div>`;
}
function opView(op) {
  const list = db.extracts.filter(e => e.opId === op.id).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  let insDue = 0, labDue = 0, insPaid = 0, labPaid = 0;
  list.forEach(e => { const x = estimates(e, op, db.rates); insPaid += num(e.insPaid); labPaid += num(e.laborPaid);
    if (!stepDone(e.insSteps, 5)) insDue += x.ins; if (!stepDone(e.laborSteps, 2)) labDue += x.labor; });
  const steps = FILE_STEPS.map(([k, t]) => { const s = op.fileSteps?.[k]; return `<div>${s?.done ? '✅' : '⬜'} ${t} <span class="num text-muted">${esc(s?.date)}</span> ${esc(s?.note)}</div>`; }).join('');
  return `<a class="btn btn-o mb-3" href="#ops">→ رجوع للعمليات</a>${head(esc(op.name) + ' — ' + esc(op.location))}
  <div class="grid md:grid-cols-2 gap-3 mb-3">
    <div class="card"><b>أرقام الملفات</b><div>ملف التأمينات: <span class="num">${esc(op.insNo || '—')}</span></div><div>رقم المكتب: <span class="num">${esc(op.officeInsNo || '—')}</span></div><div>رقم العمالة: <span class="num">${esc(op.laborNo || '—')}</span></div><div>سنة الملف: <span class="num">${esc(op.fileYear || '—')}</span></div></div>
    <div class="card"><b>خطوات الملف</b>${steps}</div></div>
  <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
    ${op.showUnpaidInFront ? stat('تأمينات لسه ما اتدفعتش (تقديري)', insDue) + stat('عمالة لسه ما اتدفعتش (تقديري)', labDue) : ''}
    ${op.showPaidInFront ? stat('تأمينات اندفعت', insPaid, 'text-secondary') + stat('عمالة اندفعت', labPaid, 'text-secondary') : ''}</div>
  <div class="card !p-0">${table(['المستخلص', 'القيمة بدون ضريبة', 'شامل الضريبة', 'الحالة', 'أضافه', ''], list.map(e => { const x = estimates(e, op, db.rates); return `<tr><td>${esc(extLabel(e))}</td><td class="num">${money(x.excl)}</td><td class="num">${money(x.incl)}</td><td>${chip(extractStatus(e))}</td><td><b>${esc(e.createdByName || '—')}</b></td><td><a class="btn btn-o" href="#ext/${esc(e.id)}">تفاصيل</a></td></tr>`; }), 'لا توجد مستخلصات لهذه العملية.')}</div>`;
}
function stepsCard(title, names, steps) {
  const doneRows = names
    .map((n, i) => ({ n, i, s: steps?.[i] }))
    .filter(({ s }) => s?.done);

  const body = doneRows.length
    ? doneRows.map(({ n, i, s }) => `
        <div class="flex items-center gap-2 flex-wrap py-1 border-b border-line/50 last:border-0">
          <span>✅ ${i + 1}. ${esc(n)}</span>
          ${s?.date ? `<span class="num text-xs text-muted bg-low px-2 py-0.5 rounded">${esc(s.date)}</span>` : ''}
          ${s?.note ? `<span class="text-xs text-primary bg-mid/60 px-2 py-0.5 rounded">ملاحظة: ${esc(s.note)}</span>` : ''}
        </div>
      `).join('')
    : `<div class="text-muted text-sm py-1">لا توجد مراحل مكتملة بعد.</div>`;

  return `<div class="card"><b>${title}</b><div class="mt-2">${body}</div></div>`;
}
function extView(e, op) {
  const x = estimates(e, op, db.rates);
  const code = (t, v) => `<div class="card flex justify-between items-center"><div><div class="text-xs text-muted">${t}</div><div class="num text-lg">${esc(v || '—')}</div></div>${v ? `<button class="btn btn-o" data-copy="${esc(v)}">نسخ</button>` : ''}</div>`;
  return `<a class="btn btn-o mb-3" href="#op/${esc(op.id)}">→ رجوع للمستخلصات</a>${head(esc(op.name) + ' — ' + esc(extLabel(e)))}
  <div class="card mb-3">${chip(extractStatus(e))} أضافه: <b>${esc(e.createdByName || '—')}</b> <span class="num text-muted">${esc((e.createdAt || '').slice(0, 10))}</span>
    <div class="text-muted">الفترة: ${esc(e.startDate || '—')} ← ${esc(e.endDate || '—')} | تاريخ العلم: ${esc(e.knownDate || '—')}</div><div>${esc(e.notes)}</div></div>
  <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">${stat('قيمة المستخلص', x.excl)}${stat('شامل الضريبة', x.incl)}${stat('التأمينات (تقديري)', x.ins, 'text-primary')}${stat('العمالة (تقديري)', x.labor, 'text-secondary')}
    ${stat('تأمينات اندفعت', e.insPaid)}${stat('عمالة اندفعت', e.laborPaid)}</div>
  <div class="grid md:grid-cols-2 gap-3 mb-3">${code('رقم المستخلص في التأمينات', e.insCode)}${code('رقم المستخلص في العمالة', e.laborCode)}${stepsCard('التأمينات الاجتماعية', INS_STEPS, e.insSteps)}${stepsCard('العمالة غير المنتظمة', LAB_STEPS, e.laborSteps)}</div>
  <div class="card mb-3">شهادات الجهاز: ${e.cert?.done ? `✅ اتقدمت <span class="num">${esc(e.cert.date)}</span> ${esc(e.cert.note)}` : 'لسه'}</div>
  ${attachmentsDetails(e)}`;
}
function accView() {
  if (scope !== 'all' && !db.ops.some(o => o.id === scope)) scope = 'all';
  const s = statement(db, scope);
  const invoices = db.invoices.filter(i => i.visible && (scope === 'all' || i.items.some(x => x.opId === scope)));
  return head('كشف الحساب والفواتير') + `<div class="flex gap-2 mb-3 flex-wrap"><select id="scope" class="ctl !pl-8"><option value="all">كل العمليات</option>${db.ops.map(o => `<option value="${esc(o.id)}" ${o.id === scope ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select><button class="btn" data-print="statement">🖨 طباعة الكشف</button></div>
  <div class="grid md:grid-cols-3 gap-3 mb-3">${stat('إجمالي اللي خلص (المستحق)', s.due)}${stat('اللي اندفع', s.paid, 'text-secondary')}${stat(s.balance >= 0 ? 'الباقي ليا (عليهم)' : 'ليهم (مدفوع بالزيادة)', Math.abs(s.balance), 'text-primary')}</div>
  <div class="card !p-0 mb-3">${table(['اسم / رقم الفاتورة', 'التاريخ', 'الإجمالي', ''], invoices.map(i => `<tr><td>${esc(i.no)}</td><td class="num">${esc(i.date)}</td><td class="num">${money(i.total)}</td><td><button class="btn btn-o" data-print="${esc(i.id)}">🖨 طباعة</button></td></tr>`), 'لا توجد فواتير ظاهرة.')}</div>
  <div class="card !p-0 mb-3">${table(['العملية', 'البند', 'المستحق', 'اتدفع منه'], s.items.map(i => `<tr><td>${esc(i.opName)}</td><td>${esc(i.label)}</td><td class="num">${money(i.amount)}</td><td class="num">${money(i.paid)}</td></tr>`), 'لا توجد بنود منتهية بعد.')}</div>
  <div class="card !p-0">${table(['التاريخ', 'ملاحظة', 'المبلغ'], s.payments.map(p => `<tr><td class="num">${esc(p.date)}</td><td>${esc(p.note)}</td><td class="num">${money(p.amount)}</td></tr>`), 'لا توجد دفعات.')}</div>`;
}
function render() {
  const [route, id] = location.hash.slice(1).split('/');
  $$('[data-tab]').forEach(a => a.classList.toggle('on', a.dataset.tab === (route === 'acc' ? 'acc' : 'ops')));
  if (route === 'acc') { view.innerHTML = accView(); return; }
  if (route === 'ext') { const e = db.extracts.find(x => x.id === id); const op = e && db.ops.find(o => o.id === e.opId); if (op) { view.innerHTML = extView(e, op); return; } }
  if (route === 'op') { const op = db.ops.find(o => o.id === id); if (op) { view.innerHTML = opView(op); return; } }
  const active = db.ops.filter(o => !isArchived(o, db.extracts)), old = db.ops.filter(o => isArchived(o, db.extracts));
  view.innerHTML = head('العمليات') + (active.map(opCard).join('') || empty('لا توجد عمليات نشطة.')) + (old.length ? `<h2 class="font-head font-semibold my-3">العمليات المنتهية</h2>` + old.map(opCard).join('') : '');
}
view.addEventListener('click', ev => {
  const box = ev.target.closest('.att-viewer');
  if (box && ev.target.closest('[data-att-zoom], [data-att-rot], [data-att-reset]')) {
    const doc = $('.att-doc', box);
    let deg = Number(box.dataset.deg || 0);
    let zoom = Number(box.dataset.zoom || 1);
    if (ev.target.closest('[data-att-rot]')) deg = (deg + 90) % 360;
    if (ev.target.closest('[data-att-zoom="in"]')) zoom = Math.min(2.2, +(zoom + 0.15).toFixed(2));
    if (ev.target.closest('[data-att-zoom="out"]')) zoom = Math.max(0.6, +(zoom - 0.15).toFixed(2));
    if (ev.target.closest('[data-att-reset]')) { deg = 0; zoom = 1; }
    box.dataset.deg = deg;
    box.dataset.zoom = zoom;
    if (doc) doc.style.transform = `scale(${zoom}) rotate(${deg}deg)`;
    return;
  }
  const c = ev.target.closest('[data-copy]'); if (c) { navigator.clipboard.writeText(c.dataset.copy).then(() => c.textContent = 'اتنسخ ✓'); return; }
  const p = ev.target.closest('[data-print]'); if (!p) return;
  if (p.dataset.print === 'statement') printStatement(scope, scope === 'all' ? 'كل العمليات' : db.ops.find(o => o.id === scope).name);
  else printInvoice(db.invoices.find(i => i.id === p.dataset.print));
});
view.addEventListener('change', ev => { if (ev.target.id === 'scope') { scope = ev.target.value; render(); } });
addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
$('#demo').hidden = !DEMO;
init({ change: render, needAuth: false });
