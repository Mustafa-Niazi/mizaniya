/* الحسابات — نفس الملف بيتنسخ في Apps Script باسم Calc عشان الشيت يطلع بنفس أرقام الموقع */
var DEFAULT_RATES = { vat: 14, ins: 18.25, labor: 3, laborAdd: 55, round: 5 };
var INS_STEPS = ['في الجهاز', 'خلص ومع المهندسة', 'معايا', 'اتقدم في التأمينات', 'اتحسب والدفع بان', 'خلص في التأمينات'];
var LAB_STEPS = ['اتقدم في العمالة غير المنتظمة', 'اتحسب والدفع بان', 'خلص في العمالة'];
var FILE_STEPS = [['docs', 'الورق معايا'], ['ins', 'اتقدم في التأمينات'], ['labor', 'اتقدم في العمالة'], ['opened', 'الملف اتفتح']];

function num(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }
function r2Calc(v) { return Math.round((num(v) + Number.EPSILON) * 100) / 100; }
function money(v) { return num(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function extLabel(e) { var s = String((e && e.num) || '').trim(); return (s.indexOf('مستخلص') >= 0 ? s : 'مستخلص (' + s + ')') + ' — ' + ((e && e.type) || 'جاري'); }
function isArchived(op, extracts) {
  if (!op) return false;
  var list = extracts || [];
  return !!op.archived || list.some(function (e) { return e && e.opId === op.id && e.type === 'ختامي'; });
}

function estimates(ext, op, rates) {
  var r = (ext && ext.rates) || rates || DEFAULT_RATES;
  var excl = num(ext && ext.valueExclVat), p = num(op && op.pct) / 100, step = num(r.round) || 1;
  var labor = excl > 0 ? excl * p * num(r.labor) / 100 + num(r.laborAdd) : 0;
  return {
    excl: r2Calc(excl),
    incl: r2Calc(excl * (1 + num(r.vat) / 100)),
    ins: r2Calc(excl * p * num(r.ins) / 100),
    labor: Math.ceil(labor / step - 1e-9) * step
  };
}
function opFee(op) {
  if (!op) return 0;
  return op.pricingMode === 'combined' ? num(op.priceCombined) : num(op.priceIns) + num(op.priceLabor);
}
function fileFee(op) {
  if (!op || op.hasFileFee === false || !(op.fileSteps && op.fileSteps.opened && op.fileSteps.opened.done)) return 0;
  return op.pricingMode === 'combined' ? num(op.priceCombined) : num(op.priceIns);
}
function stepDone(arr, i) { return !!(arr && arr[i] && arr[i].done); }
function extractStatus(e) {
  if (!e) return { text: 'اتضاف — لسه', tone: 'info' };
  var ins = stepDone(e.insSteps, 5), lab = stepDone(e.laborSteps, 2);
  if (ins && lab) return { text: 'خلص تأمينات وعمالة', tone: 'success' };
  if (ins) return { text: 'خلص تأمينات فقط', tone: 'success' };
  if (lab) return { text: 'خلص عمالة فقط', tone: 'success' };
  for (var i = 4; i >= 0; i--) if (stepDone(e.insSteps, i)) return { text: INS_STEPS[i], tone: i ? 'warning' : 'info' };
  return { text: 'اتضاف — لسه', tone: 'info' };
}
/* أتعابك على المستخلص: جزء تأمينات وجزء عمالة، كل واحد لوحده */
function feeParts(e, op) {
  var combined = !!op && op.pricingMode === 'combined';
  var defIns = num(op && (combined ? op.priceCombined : op.priceIns)), defLab = combined ? 0 : num(op && op.priceLabor);
  var legacy = e.myIns === undefined && e.myLab === undefined;
  return {
    ins: { on: legacy ? !e.noFee : !!e.myIns, amount: legacy || e.feeIns === undefined ? defIns : num(e.feeIns) },
    lab: { on: legacy ? !e.noFee && !combined : !!e.myLab, amount: legacy || e.feeLab === undefined ? defLab : num(e.feeLab) }
  };
}
function extractFee(e, op) {
  if (!e) return { full: 0, ready: 0 };
  var p = feeParts(e, op);
  var full = (p.ins.on ? p.ins.amount : 0) + (p.lab.on ? p.lab.amount : 0);
  var ready = (p.ins.on && stepDone(e.insSteps, 5) ? p.ins.amount : 0) + (p.lab.on && stepDone(e.laborSteps, 2) ? p.lab.amount : 0);
  return { full: r2Calc(full), ready: r2Calc(ready) };
}

/* ترتيب المستخلصات: برقم المستخلص، ولو مفيش رقم يبقى بتاريخ الإضافة */
function extOrder(a, b) {
  var n = function (e) { var m = String(e.num || '').match(/\d+/); return m ? Number(m[0]) : 1e9; };
  return n(a) - n(b) || String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
}
/* تسوية الزيادة (المدفوع − الحسبة) بين مستخلصات نفس العملية. kind: 'ins' أو 'labor' */
function settlement(op, extracts, rates, kind) {
  var list = (extracts || []).filter(function (e) { return e.opId === op.id; }).sort(extOrder);
  var rows = list.map(function (e) {
    var est = estimates(e, op, rates)[kind === 'ins' ? 'ins' : 'labor'], paid = num(e[kind + 'Paid']);
    var mode = e[kind + 'Extra'];
    if (mode !== 'next_extract' && mode !== 'specific_extract') mode = 'ignore';
    return { e: e, id: e.id, label: extLabel(e), est: r2Calc(est), paid: r2Calc(paid), excess: paid > 0 ? Math.max(0, r2Calc(paid - est)) : 0,
      mode: mode, target: e[kind + 'Target'] || '', received: 0, from: [], to: [], pending: 0 };
  });
  rows.forEach(function (src, i) {
    if (src.excess <= 0.009 || src.mode === 'ignore') return;
    var queue = [];
    if (src.mode === 'next_extract') queue = rows.slice(i + 1);
    else {
      for (var t = 0; t < rows.length; t++) if (rows[t].id === src.target && t !== i) queue = [rows[t]].concat(rows.slice(t + 1).filter(function (r) { return r !== src; }));
    }
    var left = src.excess;
    queue.forEach(function (dst) {
      var take = r2Calc(Math.min(left, Math.max(0, dst.est - dst.paid - dst.received)));
      if (take <= 0.009) return;
      dst.received = r2Calc(dst.received + take); left = r2Calc(left - take);
      dst.from.push({ label: src.label, amount: take }); src.to.push({ label: dst.label, amount: take });
    });
    src.pending = left > 0.009 ? left : 0;
    src.waiting = src.pending > 0 ? (src.mode === 'specific_extract' && !queue.length ? 'لسه ما اخترتش مستخلص' : 'مستني مستخلص بعده') : '';
  });
  rows.forEach(function (r) { r.required = r2Calc(Math.max(0, r.est - r.received)); });
  return rows;
}
function excessText(r) {
  var out = [];
  if (r.excess > 0.009) {
    out.push('دخل بزيادة ' + money(r.excess));
    if (r.mode === 'ignore') out.push('متجاهلة');
    r.to.forEach(function (x) { out.push('اتسوى ' + money(x.amount) + ' في ' + x.label); });
    if (r.pending) out.push('معلق ' + money(r.pending) + ' (' + r.waiting + ')');
  }
  r.from.forEach(function (x) { out.push('اتخصم له ' + money(x.amount) + ' من ' + x.label); });
  return out.join(' — ');
}
/* كشف الحساب لعملية أو للكل (opId = 'all') */
function statement(db, opId) {
  var allOps = (db && db.ops) || [];
  var allExtracts = (db && db.extracts) || [];
  var allPayments = (db && db.payments) || [];
  var rates = (db && db.rates) || DEFAULT_RATES;

  var ops = allOps.filter(function (o) { return o && (opId === 'all' || o.id === opId); });
  var items = [];
  ops.forEach(function (op) {
    var f = fileFee(op);
    if (f > 0) items.push({ id: 'file:' + op.id, opId: op.id, opName: op.name, label: 'رسوم فتح الملف', amount: r2Calc(f) });
    allExtracts.filter(function (e) { return e && e.opId === op.id; }).forEach(function (e) {
      var fee = extractFee(e, op, rates);
      if (fee.ready > 0) items.push({ id: e.id, opId: op.id, opName: op.name, label: extLabel(e), amount: r2Calc(fee.ready) });
    });
  });

  var itemMap = {};
  items.forEach(function (i) { itemMap[i.id] = i; });

  var directPaidBy = {};
  var bulkPaidBy = {};
  allPayments.forEach(function (p) {
    if (!p) return;
    var isBulk = p.opId === 'bulk';
    (p.allocations || []).forEach(function (a) {
      if (!a || !itemMap[a.itemId]) return;
      if (isBulk) bulkPaidBy[a.itemId] = (bulkPaidBy[a.itemId] || 0) + num(a.amount);
      else directPaidBy[a.itemId] = (directPaidBy[a.itemId] || 0) + num(a.amount);
    });
  });

  var allocated = 0;
  var bulkAllocated = 0;
  items.forEach(function (i) {
    var direct = r2Calc(directPaidBy[i.id] || 0);
    var bulk = r2Calc(bulkPaidBy[i.id] || 0);
    var totalPaid = r2Calc(direct + bulk);
    i.directPaid = direct;
    i.bulkPaid = bulk;
    i.paid = totalPaid;
    i.remaining = r2Calc(Math.max(0, i.amount - totalPaid));
    allocated = r2Calc(allocated + Math.min(i.amount, totalPaid));
    bulkAllocated = r2Calc(bulkAllocated + Math.min(i.amount, bulk));
  });

  var ids = ops.map(function (o) { return o.id; });
  var payments = [];
  allPayments.forEach(function (p) {
    if (!p) return;
    if (ids.indexOf(p.opId) >= 0 || (opId === 'all' && p.opId === 'bulk')) payments.push(p);
    else if (p.opId === 'bulk') {
      var share = r2Calc((p.allocations || []).reduce(function (t, a) { return a && itemMap[a.itemId] ? t + num(a.amount) : t; }, 0));
      if (share > 0) payments.push({ id: p.id, opId: p.opId, date: p.date, amount: share, note: (p.note || '') + ' (من دفعة مجمعة)', shared: true });
    }
  });

  var knownIds = {};
  allOps.forEach(function (o) { if (o) knownIds['file:' + o.id] = true; });
  allExtracts.forEach(function (e) { if (e) knownIds[e.id] = true; });

  var unallocated = 0;
  payments.forEach(function (p) {
    if (p.shared) return;
    var allocSum = (p.allocations || []).reduce(function (s, a) {
      return a && knownIds[a.itemId] ? s + num(a.amount) : s;
    }, 0);
    var extra = r2Calc(num(p.amount) - allocSum);
    if (extra > 0.009) unallocated = r2Calc(unallocated + extra);
  });

  var due = r2Calc(items.reduce(function (s, i) { return s + i.amount; }, 0));
  var paid = r2Calc(payments.reduce(function (s, p) { return s + num(p.amount); }, 0));
  var balance = r2Calc(due - paid);

  return {
    items: items,
    payments: payments,
    due: due,
    paid: paid,
    allocated: allocated,
    bulkAllocated: bulkAllocated,
    unallocated: unallocated,
    balance: balance
  };
}
