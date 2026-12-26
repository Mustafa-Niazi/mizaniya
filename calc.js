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
/* أتعابك المستحقة على مستخلص */
function extractFee(e, op, rates) {
  if (!e) return { full: 0, ready: 0 };
  var noFee = !!e.noFee;
  var full = noFee ? 0 : opFee(op);
  var ins = stepDone(e.insSteps, 5), lab = stepDone(e.laborSteps, 2), sep = op && op.pricingMode !== 'combined';
  var ready = 0;
  if (!noFee) {
    if (ins && lab) ready = full;
    else if (ins && sep) ready = num(op.priceIns);
    else if (lab && sep) ready = num(op.priceLabor);
  }
  var est = estimates(e, op, rates);
  if (ins && e.insExtra === 'op_fee') ready -= Math.max(0, num(e.insPaid) - est.ins);
  if (lab && e.laborExtra === 'op_fee') ready -= Math.max(0, num(e.laborPaid) - est.labor);
  return { full: r2Calc(full), ready: Math.max(0, r2Calc(ready)) };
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
  var payments = allPayments.filter(function (p) {
    return p && (ids.indexOf(p.opId) >= 0 || (opId === 'all' && p.opId === 'bulk'));
  });

  var knownIds = {};
  allOps.forEach(function (o) { if (o) knownIds['file:' + o.id] = true; });
  allExtracts.forEach(function (e) { if (e) knownIds[e.id] = true; });

  var unallocated = 0;
  payments.forEach(function (p) {
    var allocSum = (p.allocations || []).reduce(function (s, a) {
      return a && knownIds[a.itemId] ? s + num(a.amount) : s;
    }, 0);
    var extra = r2Calc(num(p.amount) - allocSum);
    if (extra > 0.009) unallocated = r2Calc(unallocated + extra);
  });

  var due = r2Calc(items.reduce(function (s, i) { return s + i.amount; }, 0));
  var paid = r2Calc(payments.reduce(function (s, p) { return s + num(p.amount); }, 0));
  var remainingItems = r2Calc(items.reduce(function (s, i) { return s + i.remaining; }, 0));
  var balance = opId === 'all' ? r2Calc(due - paid) : remainingItems;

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
