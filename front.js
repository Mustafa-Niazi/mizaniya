import { init, db, DEMO, $, $$, esc, chip, empty, stat, table, head, driveUrl, ATTACH, printInvoice, printStatement, balanceLabel, accountHtml, liveDoc, section, dataTable, showSec, invoiceAccount, opNumbers, viewMode, setViewMode, viewPicker } from './core.js';

let scope = 'all';
const view = $('#view');

const g = () => globalThis;
const fmtDMY = v => {
  if (!v) return '—';
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v);
};
const safeExtLabel = e => (typeof g().extLabel === 'function' ? g().extLabel(e) : `${e?.num || ''} — ${e?.type || 'جاري'}`);
const safeIsArchived = (op, extracts) => (typeof g().isArchived === 'function' ? g().isArchived(op, extracts) : !!op?.archived);
const safeEstimates = (ext, op, rates) => (typeof g().estimates === 'function' ? g().estimates(ext, op, rates) : { excl: 0, incl: 0, ins: 0, labor: 0 });
const safeNum = v => (typeof g().num === 'function' ? g().num(v) : (parseFloat(v) || 0));
const safeMoney = v => (typeof g().money === 'function' ? g().money(v) : safeNum(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const safeStatement = (d, s) => (typeof g().statement === 'function' ? g().statement(d, s, true) : { pending: [], pendingTotal: 0, items: [], payments: [], due: 0, paid: 0, allocated: 0, bulkAllocated: 0, unallocated: 0, balance: 0 });
const safeStepDone = (arr, i) => (typeof g().stepDone === 'function' ? g().stepDone(arr, i) : !!(arr && arr[i] && arr[i].done));
const safeExtractStatus = e => (typeof g().extractStatus === 'function' ? g().extractStatus(e) : { text: '—', tone: 'info' });
const fileStepsList = () => g().FILE_STEPS || [['docs', 'الورق معايا'], ['ins', 'اتقدم في التأمينات'], ['labor', 'اتقدم في العمالة'], ['opened', 'الملف اتفتح']];
const insStepsList = () => g().INS_STEPS || ['في الجهاز', 'خلص ومع المهندسة', 'معايا', 'اتقدم في التأمينات', 'اتحسب والدفع بان', 'خلص في التأمينات'];
const labStepsList = () => g().LAB_STEPS || ['اتقدم في العمالة غير المنتظمة', 'اتحسب والدفع بان', 'خلص في العمالة'];

function driveId(url) {
  const m = String(url || '').match(/[-\w]{25,}/);
  return m ? m[0] : '';
}

function safeUrl(a) {
  const raw = String(driveUrl(a) || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  return '';
}

function previewUrl(a) {
  const raw = safeUrl(a);
  if (!raw) return '';
  const id = driveId(raw);
  if (id) return `https://drive.google.com/file/d/${id}/preview`;
  return raw.replace(/\/view.*$/, '/preview');
}

/* ---------- مرفقات المستخلص (3 details فقط + بدون دوران/تكبير + ارتفاع 480px) ---------- */
function attachmentsDetails(e, op) {
  const list = Array.isArray(e?.attachments) ? e.attachments : [];
  const extTitle = e ? safeExtLabel(e) : '';
  const mainKinds = [
    ['extract', `المستخلص — ${extTitle}`, ['extract']],
    ['insurance', `مخالصة التأمينات — ${extTitle}`, ['insurance', 'ins']],
    ['labor', `مخالصة العمالة — ${extTitle}`, ['labor']],
  ];

  if (op) mainKinds.push(['doc', `مستندات العقد — ${op.name}`, ['doc'], (op.docFiles || []).map(a => ({ ...a, kind: 'doc' }))]);
  const sections = mainKinds.filter(([kind]) => e || kind === 'doc').map(([kind, headingLabel, aliases, source]) => {
    const items = (source || list).filter(a => a && aliases.includes(a.kind) && safeUrl(a));

    if (!items.length) {
      return `
        <details class="border border-line rounded-lg p-4 mb-3">
          <summary class="cursor-pointer font-semibold text-base">${esc(headingLabel)}</summary>
          <div class="text-muted text-sm mt-2">لا توجد مرفقات.</div>
        </details>
      `;
    }

    const tabs = items.map((a, i) => {
      const rawUrl = safeUrl(a);
      const prevUrl = previewUrl(a);
      return `<button type="button" class="btn btn-o !py-1.5 !px-3 text-sm ${i === 0 ? '!border-primary !bg-mid' : ''}" data-att-pick="${i}" data-src="${esc(prevUrl)}" data-raw="${esc(rawUrl)}" data-name="${esc(a.name || headingLabel)}">${esc(a.title || (kind === 'doc' ? 'عقد' : 'ملف ' + (i + 1)))}</button>`;
    }).join('');

    const first = items[0];
    const firstRaw = safeUrl(first);
    const firstPrev = previewUrl(first);

    return `
      <details class="border border-line rounded-lg p-4 mb-3" ${kind === 'extract' || kind === 'doc' ? 'open' : ''}>
        <summary class="cursor-pointer font-semibold text-base">${esc(headingLabel)}</summary>
        <div class="att-viewer mt-3 border border-line rounded-lg bg-low overflow-hidden">
          <div class="flex items-center justify-between gap-2 flex-wrap px-3 py-2.5 border-b border-line bg-surface">
            <div class="flex items-center gap-1.5 flex-wrap">${tabs}</div>
            <a class="att-raw btn btn-o !py-1.5 !px-3 text-sm" href="${esc(firstRaw)}" target="_blank" rel="noopener noreferrer">فتح في نافذة جديدة ↗</a>
          </div>
          <div class="att-stage h-[480px] bg-low p-0">
            <iframe class="att-frame block w-full h-full border-0 bg-white" loading="lazy" src="${esc(firstPrev)}"></iframe>
          </div>
        </div>
      </details>
    `;
  }).join('');

  return `<div class="mt-3 text-base">${sections}</div>`;
}

const attSection = (count, body) => `<details class="sec"><summary><span>📎 عرض المرفقات</span><span class="num">${count}</span></summary><div class="sec-body">${body}</div></details>`;

/* ---------- الشاشات ---------- */
function opCard(op) {
  const list = db.extracts.filter(e => e.opId === op.id);
  const archived = safeIsArchived(op, db.extracts);
  return `<div class="card flex items-center justify-between gap-3 mb-2">
    <div><div class="font-head text-base font-semibold">${esc(op.name)} <span class="chip ${archived ? 'bg-mid' : 'bg-success text-on-success'}">${archived ? 'منتهية' : 'نشطة'}</span></div>
    <div class="text-muted">📍 ${esc(op.location)} — النسبة: ${esc(op.pct)}% — ${list.length} مستخلص</div>${opNumbers(op)}</div>
    <a class="btn" href="#op/${esc(op.id)}">تفاصيل ←</a></div>`;
}

/* الشكل المتقدم: كل عملية في لستة، وجواها لستة المستخلصات */
function opSection(op) {
  const list = db.extracts.filter(e => e.opId === op.id).sort(g().extOrder);
  return section('f-adv-' + op.id, esc(op.name), list.length + ' مستخلص', `<div class="flex items-center justify-between gap-2 flex-wrap mb-2"><div><div class="text-muted">📍 ${esc(op.location)} — النسبة: ${esc(op.pct)}%</div>${opNumbers(op)}</div><a class="btn" href="#op/${esc(op.id)}">تفاصيل ←</a></div>` +
    section('f-adv-ext-' + op.id, 'المستخلصات', list.length, table(['المستخلص', 'القيمة بدون ضريبة', 'الحالة', ''], list.map(e => `<tr><td>${esc(safeExtLabel(e))}</td><td class="num">${safeMoney(safeEstimates(e, op, db.rates).excl)}</td><td>${chip(safeExtractStatus(e))}</td><td><a class="btn btn-o" href="#ext/${esc(e.id)}">تفاصيل</a></td></tr>`), 'مفيش مستخلصات.')));
}

function opView(op) {
  const list = db.extracts.filter(e => e.opId === op.id).sort(g().extOrder);
  let insDue = 0, labDue = 0, insPaid = 0, labPaid = 0;
  list.forEach(e => {
    const x = safeEstimates(e, op, db.rates);
    insPaid += safeNum(e.insPaid);
    labPaid += safeNum(e.laborPaid);
    if (!safeStepDone(e.insSteps, 5)) insDue += x.ins;
    if (!safeStepDone(e.laborSteps, 2)) labDue += x.labor;
  });

  const doneSteps = fileStepsList()
    .map(([k, t]) => ({ k, t, s: op.fileSteps?.[k] }))
    .filter(({ s }) => s?.done);
  const stepsHtml = doneSteps.length
    ? doneSteps.map(({ t, s }) => `<div class="py-1 text-base font-medium">✅ ${esc(t)} <span class="num text-sm text-muted">${esc(fmtDMY(s?.date))}</span> ${s?.note ? `<span class="text-sm text-primary bg-mid/60 px-2 py-0.5 rounded mr-1">ملاحظة: ${esc(s.note)}</span>` : ''}</div>`).join('')
    : '<div class="text-muted text-sm mt-1">لا توجد خطوات مكتملة بعد.</div>';

  const fileNote = op.fileNote || op.notes || '';
  const codeRow = (label, val) => `<div class="flex items-center justify-between gap-2 py-1 border-b border-line/40 last:border-0">
    <span>${label}: <b class="num text-lg">${esc(val || '—')}</b></span>
    ${val ? `<button type="button" class="btn btn-o !py-0.5 !px-2 text-xs" data-copy="${esc(val)}">نسخ</button>` : ''}
  </div>`;

  return `<a class="btn btn-o mb-3" href="#ops">→ رجوع للعمليات</a>${head(esc(op.name) + ' — ' + esc(op.location))}
  <div class="grid md:grid-cols-2 gap-3 mb-3">
    <div class="card">
      <b>أرقام الملفات</b>
      <div class="mt-1">
        ${codeRow('رقم طلب ملف التأمينات', op.requestNo)}
        ${codeRow('الرقم التأميني', op.insNo)}
        ${codeRow('رقم المكتب', op.officeInsNo)}
        ${codeRow('رقم العمالة', op.laborNo)}
        <div class="py-1 text-sm text-muted">سنة الملف: <span class="num">${esc(op.fileYear || '—')}</span></div>
      </div>
    </div>
    <div class="card">
      <b>خطوات الملف (المكتملة فقط)</b>
      <div class="mt-1">${stepsHtml}</div>
      ${fileNote ? `<div class="mt-3 bg-mid/60 text-primary px-3 py-2 rounded text-base"><b>ملاحظات فتح الملف:</b> ${esc(fileNote)}</div>` : ''}
    </div>
  </div>
  ${(op.docFiles || []).length ? attSection(op.docFiles.length, attachmentsDetails(null, op)) : ''}
  <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
    ${op.showUnpaidInFront ? stat('تأمينات لسه ما اتدفعتش (تقديري)', insDue) + stat('عمالة لسه ما اتدفعتش (تقديري)', labDue) : ''}
    ${op.showPaidInFront ? stat('تأمينات اندفعت', insPaid, 'text-secondary') + stat('عمالة اندفعت', labPaid, 'text-secondary') : ''}</div>
  <div class="card !p-0">${table(['المستخلص', 'القيمة بدون ضريبة', 'شامل الضريبة', 'الحالة', 'أضافه', ''], list.map(e => {
    const x = safeEstimates(e, op, db.rates);
    return `<tr><td>${esc(safeExtLabel(e))}</td><td class="num">${safeMoney(x.excl)}</td><td class="num">${safeMoney(x.incl)}</td><td>${chip(safeExtractStatus(e))}</td><td><b>${esc(e.createdByName || '—')}</b></td><td><a class="btn btn-o" href="#ext/${esc(e.id)}">تفاصيل</a></td></tr>`;
  }), 'لا توجد مستخلصات لهذه العملية.')}</div>`;
}

function stepsCard(title, names, steps, first) {
  const doneRows = names
    .map((n, i) => ({ n, i, s: steps?.[i] }))
    .filter(({ s }) => s?.done);

  const have = first?.done ? `<div class="flex items-center gap-2 flex-wrap py-1.5 border-b border-line/50 text-base"><span>✅ الورق معايا</span>${first.date ? `<span class="num text-xs text-muted bg-low px-2 py-0.5 rounded">${esc(fmtDMY(first.date))}</span>` : ''}</div>` : '';
  const body = doneRows.length
    ? doneRows.map(({ n, i, s }) => `
        <div class="flex items-center gap-2 flex-wrap py-1.5 border-b border-line/50 last:border-0 text-base">
          <span>✅ ${i + 1}. ${esc(n)}</span>
          ${s?.date ? `<span class="num text-xs text-muted bg-low px-2 py-0.5 rounded">${esc(fmtDMY(s.date))}</span>` : ''}
          ${s?.note ? `<span class="text-xs text-primary bg-mid/60 px-2 py-0.5 rounded">ملاحظة: ${esc(s.note)}</span>` : ''}
        </div>
      `).join('')
    : have ? '' : `<div class="text-muted text-sm py-1">لا توجد مراحل مكتملة بعد.</div>`;

  return `<div class="card"><b>${title}</b><div class="mt-2">${have}${body}</div></div>`;
}

/* تقديري → المطلوب (لما يتحسب) → المدفوع (لما يندفع). الصفر قيمة عادية */
function moneyCard(e, kind, estimate, cls) {
  const name = kind === 'ins' ? 'التأمينات' : 'العمالة';
  const has = v => v !== undefined && v !== null && String(v) !== '';
  const calculated = safeStepDone(kind === 'ins' ? e.insSteps : e.laborSteps, kind === 'ins' ? 4 : 1);
  if (has(e[kind + 'Paid'])) return stat(name + ' المدفوعة', safeNum(e[kind + 'Paid']), cls);
  if (calculated && has(e[kind + 'Required'])) return stat(kind === 'ins' ? 'المطلوب للتأمينات' : 'المطلوب للعمالة', safeNum(e[kind + 'Required']), cls);
  return stat(name + ' (تقديري)', estimate, cls);
}

function extView(e, op) {
  const x = safeEstimates(e, op, db.rates);
  const code = (t, v) => `<div class="card flex justify-between items-center"><div><div class="text-xs text-muted">${t}</div><div class="num text-lg">${esc(v || '—')}</div></div>${v ? `<button class="btn btn-o" data-copy="${esc(v)}">نسخ</button>` : ''}</div>`;
  return `<a class="btn btn-o mb-3" href="#op/${esc(op.id)}">→ رجوع للمستخلصات</a>${head(esc(op.name) + ' — ' + esc(safeExtLabel(e)))}
  <div class="card mb-3 text-base">${chip(safeExtractStatus(e))} أضافه: <b>${esc(e.createdByName || '—')}</b> <span class="num text-muted">${esc(fmtDMY((e.createdAt || '').slice(0, 10)))}</span>
    <div class="text-muted">الفترة: ${esc(fmtDMY(e.startDate))} ← ${esc(fmtDMY(e.endDate))} | تاريخ العلم: ${esc(fmtDMY(e.knownDate))}</div>
    ${e.notes ? `<div class="mt-2 inline-block bg-mid/60 text-primary px-2.5 py-1 rounded text-sm">ملاحظة: ${esc(e.notes)}</div>` : ''}</div>
  <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">${stat('قيمة المستخلص', x.excl)}${stat('شامل الضريبة', x.incl)}${moneyCard(e, 'ins', x.ins, 'text-primary')}${moneyCard(e, 'labor', x.labor, 'text-secondary')}</div>
  <div class="grid md:grid-cols-2 gap-3 mb-3">${code('رقم المستخلص في التأمينات', e.insExtractNo || e.insCode)}${code('رقم المستخلص في العمالة', e.laborCode)}${stepsCard('التأمينات الاجتماعية', insStepsList(), e.insSteps)}${stepsCard('العمالة غير المنتظمة', labStepsList(), e.laborSteps, e.laborHave)}</div>
  <div class="card mb-3 text-base">شهادات الجهاز: ${e.cert?.done ? `✅ اتقدمت <span class="num">${esc(fmtDMY(e.cert.date))}</span> ${e.cert.note ? `<span class="text-xs text-primary bg-mid/60 px-2 py-0.5 rounded mr-1">ملاحظة: ${esc(e.cert.note)}</span>` : ''}` : 'لسه'}</div>
  ${attSection((e.attachments || []).length + (op.docFiles || []).length, attachmentsDetails(e, op))}`;
}

function accView() {
  if (scope !== 'all' && !db.ops.some(o => o.id === scope)) scope = 'all';
  const s = safeStatement(db, scope);
  /* كشف «الكل» يظهر كمان جوه كل عقد، بس بالجزء اللي يخصه */
  const shown = db.invoices.filter(i => i.visible && (scope === 'all' || (i.type === 'statement' ? (!i.scope || i.scope === 'all' || i.scope === scope) : i.items.some(x => x.opId === scope))))
    .map(i => i.type === 'statement' && scope !== 'all' ? { ...i, scope } : i);
  const vis = db.front;
  const docSec = (key, title, list, field) => showSec(vis, key) ? section(key, title, list.length, dataTable(key, [
    { label: 'الاسم', html: i => esc(i.no), sort: i => String(i.no) }, { label: 'التاريخ', cls: 'num', html: i => esc(fmtDMY(i.date)), sort: i => i.date || '' },
    { label: field === 'balance' ? 'الرصيد' : 'المبلغ', cls: 'num', html: i => field === 'balance' ? balanceLabel(i.balance) + ': ' + safeMoney(Math.abs(i.balance)) : safeMoney(i.total), sort: i => Number(i[field]) || 0 },
    ...(field === 'total' ? [{ label: 'الحساب', html: i => { const a = invoiceAccount(i.items); return a.rest <= 0.009 ? 'اتحاسبت كلها' : `اتحاسب ${safeMoney(a.got)} — باقي ${safeMoney(a.rest)}`; } }] : []),
    { label: 'طباعة', html: i => `<button class="btn btn-o" data-print="${esc(i.id)}">🖨 طباعة</button>` }], list)) : '';
  const extra = docSec('invoices', 'الفواتير', shown.filter(i => i.type !== 'statement'), 'total') + docSec('statements', 'كشوف الحساب', shown.filter(i => i.type === 'statement').map(liveDoc), 'balance');
  const free = scope === 'all' ? 0 : safeStatement(db, 'all').unallocated;
  const freeNote = free > 0.009 && s.balance > 0 ? `<div class="bg-info text-on-info rounded p-2 mb-3">فيه رصيد ${safeMoney(free)} لسه ما اتوزعش على العمليات. لو اتحسب على دي الباقي يبقا ${safeMoney(Math.max(0, Math.round((s.balance - free) * 100) / 100))}.</div>` : '';
  return head('كشف الحساب والفواتير') + `<div class="flex gap-2 mb-3 flex-wrap"><select id="scope" class="ctl !pl-8"><option value="all">كل العمليات</option>${db.ops.map(o => `<option value="${esc(o.id)}" ${o.id === scope ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select><button class="btn" data-print="statement">🖨 طباعة الكشف</button></div>
  ${freeNote}${accountHtml(s, undefined, { vis, extra, front: true })}`;
}

function render() {
  const [route, id] = location.hash.slice(1).split('/');
  $$('[data-tab]').forEach(a => a.classList.toggle('on', a.dataset.tab === (route === 'acc' ? 'acc' : 'ops')));
  if (route === 'acc') { view.innerHTML = accView(); return; }
  if (route === 'ext') { const e = db.extracts.find(x => x.id === id); const op = e && db.ops.find(o => o.id === e.opId); if (op) { view.innerHTML = extView(e, op); return; } }
  if (route === 'op') { const op = db.ops.find(o => o.id === id); if (op) { view.innerHTML = opView(op); return; } }
  const active = db.ops.filter(o => !safeIsArchived(o, db.extracts));
  const old = db.ops.filter(o => safeIsArchived(o, db.extracts));
  const card = viewMode() === 'advanced' ? opSection : opCard;
  view.innerHTML = head('العمليات') + viewPicker() + (active.map(card).join('') || empty('لا توجد عمليات نشطة.')) + (old.length ? `<h2 class="font-head font-semibold my-3">العمليات المنتهية</h2>` + old.map(card).join('') : '');
}

view.addEventListener('click', ev => {
  const box = ev.target.closest('.att-viewer');
  if (box) {
    const pick = ev.target.closest('[data-att-pick]');
    if (pick) {
      box.querySelectorAll('[data-att-pick]').forEach(b => b.classList.remove('!border-primary', '!bg-mid'));
      pick.classList.add('!border-primary', '!bg-mid');
      const raw = box.querySelector('.att-raw');
      if (raw) raw.href = pick.dataset.raw;
      const stage = box.querySelector('.att-stage');
      if (stage) {
        stage.innerHTML = `<iframe class="att-frame block w-full h-full border-0 bg-white" src="${esc(pick.dataset.src)}"></iframe>`;
      }
      return;
    }
  }
  const c = ev.target.closest('[data-copy]');
  if (c) {
    navigator.clipboard?.writeText(c.dataset.copy).then(() => {
      c.textContent = 'اتنسخ ✓';
      setTimeout(() => { c.textContent = 'نسخ'; }, 1200);
    });
    return;
  }
  const p = ev.target.closest('[data-print]');
  if (!p) return;
  if (p.dataset.print === 'statement') {
    const opName = scope === 'all' ? 'كل العمليات' : (db.ops.find(o => o.id === scope)?.name || 'كشف حساب');
    printStatement(opName, safeStatement(db, scope), db.front, true);
  } else {
    const inv = db.invoices.find(i => i.id === p.dataset.print);
    if (inv) printInvoice(inv.type === 'statement' && scope !== 'all' ? { ...inv, scope } : inv, true);
  }
});

view.addEventListener('change', ev => { if (ev.target.id === 'scope') { scope = ev.target.value; render(); } if (ev.target.id === 'view-mode') { setViewMode(ev.target.value); render(); } });
addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
$('#demo').hidden = !DEMO;
init({ change: render, needAuth: false });
