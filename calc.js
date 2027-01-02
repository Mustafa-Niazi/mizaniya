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
  if (op.archived === true) return true;
  if (op.archived === false) return false;
  return (extracts || []).some(function (e) { return e && e.opId === op.id && e.type === 'ختامي' && stepDone(e.insSteps, 5) && stepDone(e.laborSteps, 2); });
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
/* أتعاب فتح الملف: بتتحسب من أول ما الورق يبقى معايا (أو تعلّم «احسبها من دلوقتي»)، و"تخلص" لما الملف يتفتح.
   ولو السعر «سوا» تخلص لما التأمينات والعمالة الاتنين يتعملوا */
function fileFee(op) {
  var st = (op && op.fileSteps) || {};
  if (!op || op.hasFileFee === false || !(op.feeNow || (st.docs && st.docs.done) || (st.opened && st.opened.done))) return 0;
  return op.pricingMode === 'combined' ? num(op.priceCombined) : num(op.priceIns);
}
function fileDone(op) {
  var st = (op && op.fileSteps) || {};
  return !!(st.opened && st.opened.done && (op.pricingMode !== 'combined' || (st.labor && st.labor.done)));
}
function stepDone(arr, i) { return !!(arr && arr[i] && arr[i].done); }
function extractStatus(e) {
  if (!e) return { text: 'اتضاف — لسه', tone: 'info' };
  var ins = stepDone(e.insSteps, 5), lab = stepDone(e.laborSteps, 2);
  if (ins && lab) return { text: 'خلص تأمينات وعمالة', tone: 'success' };
  var insTxt = ins ? 'خلص' : '';
  for (var i = 4; !insTxt && i >= 0; i--) if (stepDone(e.insSteps, i)) insTxt = ['في الجهاز', 'مع المهندسة', 'معايا', 'اتقدم', 'اتحسب'][i];
  var labTxt = lab ? 'خلص' : stepDone(e.laborSteps, 1) ? 'اتحسب' : stepDone(e.laborSteps, 0) ? 'اتقدم' : e.laborHave && e.laborHave.done ? 'معايا' : '';
  if (ins && !labTxt) return { text: 'خلص تأمينات فقط', tone: 'success' };
  if (lab && !insTxt) return { text: 'خلص عمالة فقط', tone: 'success' };
  var text = [insTxt ? 'تأمينات: ' + insTxt : '', labTxt ? 'عمالة: ' + labTxt : ''].filter(Boolean).join(' · ');
  if (!text) return { text: 'اتضاف — لسه', tone: 'info' };
  return { text: text, tone: ins || lab ? 'success' : text === 'تأمينات: في الجهاز' ? 'info' : 'warning' };
}
/* أتعابك على المستخلص: '' = زي العقد (بيمشي مع سعر العقد حتى لو اتغير)، 'separate' = منفصلين بسعر خاص، 'extra' = زيادة على العقد */
function feeChoiceOf(e) { return e && (e.feeChange === 'separate' || e.feeChange === 'extra') ? e.feeChange : ''; }
function feeParts(e, op) {
  var choice = feeChoiceOf(e), combined = !!op && op.pricingMode === 'combined';
  var on = function (v) { return v === undefined ? !e.noFee : !!v; };
  var mode = choice === 'separate' ? 'separate' : combined ? 'combined' : 'separate';
  var extra = choice === 'extra' ? num(e.feeExtra) : 0;
  var ins = choice === 'separate' ? num(e.feeIns) : num(op && op.priceIns), lab = choice === 'separate' ? num(e.feeLab) : num(op && op.priceLabor);
  var insOn = on(e.myIns), labOn = on(e.myLab);
  /* الزيادة في العقد المنفصل بتتضاف على التأمينات، ولو مش محسوبة فعلى العمالة */
  if (mode === 'separate' && extra > 0) { if (insOn) ins += extra; else lab += extra; }
  if (mode === 'separate' && extra < 0) { /* التخفيض من التأمينات الأول، والباقي من العمالة */
    var cut = insOn ? Math.min(ins, -extra) : 0; ins -= cut; lab = Math.max(0, lab + extra + cut); }
  return { mode: mode, choice: choice, extra: extra, ins: { on: insOn, amount: ins }, lab: { on: labOn, amount: lab },
    both: { on: on(e.myBoth) || !!(e.myIns || e.myLab), amount: Math.max(0, num(op && op.priceCombined) + extra) } };
}
function extractFee(e, op) {
  var out = { full: 0, ready: 0, readyKind: '', pendingKind: '' };
  if (!e) return out;
  var p = feeParts(e, op), insDone = stepDone(e.insSteps, 5), labDone = stepDone(e.laborSteps, 2);
  var parts = p.mode === 'combined'
    ? [{ on: p.both.on, amount: p.both.amount, done: insDone && labDone, name: 'تأمينات + عمالة' }]
    : [{ on: p.ins.on, amount: p.ins.amount, done: insDone, name: 'تأمينات' }, { on: p.lab.on, amount: p.lab.amount, done: labDone, name: 'عمالة' }];
  var ready = [], pending = [];
  /* تخفيض خلى السعر صفر: البند يفضل ظاهر بصفر */
  var counted = parts.filter(function (x) { return x.on; });
  var zero = !!p.choice && counted.length > 0 && counted.every(function (x) { return x.amount <= 0; });
  if (zero) {
    out.zero = true; out.done = counted.every(function (x) { return x.done; });
    out[out.done ? 'readyKind' : 'pendingKind'] = counted.map(function (x) { return x.name; }).join(' + ');
    return out;
  }
  parts.forEach(function (x) {
    if (!x.on || x.amount <= 0) return;
    out.full += x.amount;
    if (x.done) { out.ready += x.amount; ready.push(x.name); } else pending.push(x.name);
  });
  out.full = r2Calc(out.full); out.ready = r2Calc(out.ready);
  out.readyKind = ready.join(' + '); out.pendingKind = pending.join(' + ');
  return out;
}
/* فرق السعر عن العقد: سعر العقد، والسعر الحالي */
function diffText(old, now) {
  var d = r2Calc(now - old);
  return 'سعر العقد ' + money(old) + ' ← السعر الحالي ' + money(now) + (Math.abs(d) < 0.01 ? '' : d > 0 ? ' (زيادة ' + money(d) + ')' : ' (تخفيض ' + money(-d) + ')');
}
function feeDiff(e, op) {
  if (!feeChoiceOf(e)) return '';
  var plain = {}; for (var k in e) plain[k] = e[k]; plain.feeChange = '';
  return diffText(extractFee(plain, op).full, extractFee(e, op).full);
}
/* باكدج: كذا مستخلص بسعر واحد. متسجلة في العقد op.packs = [{id, members, price, reason, front}] */
function packsOf(db) {
  var out = { packs: {}, alias: {} };
  ((db && db.ops) || []).forEach(function (o) {
    (o.packs || []).forEach(function (k) {
      var m = ((db && db.extracts) || []).filter(function (e) { return e.opId === o.id && (k.members || []).indexOf(e.id) >= 0; }).sort(extOrder);
      if (!m.length) return;
      out.packs[k.id] = { pack: k, op: o, members: m };
      m.forEach(function (e) { out.alias[e.id] = k.id; });
    });
  });
  return out;
}
/* أنهي أتعاب داخلة في الباكدج لكل مستخلص. اللي مش داخل: مش عليك ومش بيتحسب */
function packParts(x, e) {
  var set = x.pack && x.pack.parts && x.pack.parts[e.id];
  if (set) return { ins: !!set.ins, lab: !!set.lab };
  var p = feeParts(e, x.op);
  return p.mode === 'combined' ? { ins: p.both.on, lab: p.both.on } : { ins: p.ins.on, lab: p.lab.on };
}
function packInfo(x) {
  var done = true, normal = 0;
  var names = x.members.map(function (e) {
    var p = packParts(x, e), ins = stepDone(e.insSteps, 5), lab = stepDone(e.laborSteps, 2);
    if (!p.ins && !p.lab) done = done && ins && lab;
    else done = done && (!p.ins || ins) && (!p.lab || lab);
    var plain = {}; for (var k in e) plain[k] = e[k];
    plain.feeChange = ''; plain.noFee = false; plain.myIns = p.ins; plain.myLab = p.lab; plain.myBoth = p.ins || p.lab;
    normal += extractFee(plain, x.op).full;
    var kind = p.ins && p.lab ? 'تأمينات وعمالة' : p.ins ? 'تأمينات' : p.lab ? 'عمالة' : '';
    return extLabel(e) + (kind ? ' ' + kind : '');
  });
  var price = r2Calc(x.pack.price), why = [diffText(r2Calc(normal), price), x.pack.reason ? 'السبب: ' + x.pack.reason : ''].filter(Boolean).join(' — ');
  return { price: price, done: done, why: why, whyFront: x.pack.front ? why : '',
    label: names.join(' + '), date: x.members.map(doneDate).sort().pop() };
}
/* تاريخ خلوص المستخلص (لكشف الحساب بمدة) */
function doneDate(e) {
  var d = [e.insSteps && e.insSteps[5], e.laborSteps && e.laborSteps[2]].filter(function (s) { return s && s.done && s.date; }).map(function (s) { return s.date; }).sort();
  return d.length ? d[d.length - 1] : String(e.createdAt || '').slice(0, 10);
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
/* اسم ملف المرفق على الدرايف */
function fileBase(kind, e) {
  var n = String((e && e.num) || '').trim();
  var name = (n.indexOf('مستخلص') >= 0 ? n : 'مستخلص ' + n) + (e && e.type && e.type !== 'جاري' ? ' ' + e.type : '');
  return kind === 'extract' ? name : (kind === 'labor' ? 'شهادة عمالة' : 'شهادة تأمينات') + ' ' + name;
}
/* جوه فولدر العقد: مستخلصات / تأمينات / عمالة */
function subFolder(kind) { return kind === 'extract' ? 'مستخلصات' : kind === 'labor' ? 'عمالة' : 'تأمينات'; }
/* الدفعة راحت فين. only = مجموعة البنود المطلوبة (لكشف عملية واحدة) */
function paymentTo(db, p, only) {
  var names = {};
  (db.ops || []).forEach(function (o) { names['file:' + o.id] = o.name + ' — فتح الملف'; });
  (db.extracts || []).forEach(function (e) { var o = (db.ops || []).filter(function (x) { return x.id === e.opId; })[0]; names[e.id] = (o ? o.name : '') + ' — ' + extLabel(e); });
  var full = {};
  (db.ops || []).forEach(function (o) { full['file:' + o.id] = fileFee(o); });
  (db.extracts || []).forEach(function (e) { var o = (db.ops || []).filter(function (x) { return x.id === e.opId; })[0]; full[e.id] = extractFee(e, o).full; });
  var pk = packsOf(db), key = function (id) { return pk.alias[id] || id; };
  Object.keys(pk.packs).forEach(function (id) { var i = packInfo(pk.packs[id]); names[id] = pk.packs[id].op.name + ' — ' + i.label; full[id] = i.price; });
  /* اللي اندفع على البند قبل الدفعة دي */
  var order = (db.payments || []).slice().sort(function (a, b) { return String(a.date).localeCompare(String(b.date)) || String(a.id).localeCompare(String(b.id)); });
  var before = {};
  for (var i = 0; i < order.length && order[i].id !== p.id; i++) (order[i].allocations || []).forEach(function (a) { before[key(a.itemId)] = num(before[key(a.itemId)]) + num(a.amount); });
  var out = [], used = 0;
  var merged = [];
  (p.allocations || []).forEach(function (a) {
    var id = key(a.itemId), had = merged.filter(function (m) { return m.itemId === id; })[0];
    if (had) had.amount = r2Calc(had.amount + num(a.amount)); else merged.push({ itemId: id, amount: num(a.amount) });
  });
  merged.forEach(function (a) {
    if (!names[a.itemId]) return;
    used += num(a.amount);
    var left = r2Calc(full[a.itemId] - num(before[a.itemId]) - num(a.amount));
    var had = num(before[a.itemId]), note;
    if (had > 0.009) note = ' من الباقي ' + money(full[a.itemId] - had) + (left > 0.009 ? ' — فاضل ' + money(left) : ' — كده خلص') + ' (أصل المبلغ ' + money(full[a.itemId]) + ')';
    else note = left > 0.009 ? ' من ' + money(full[a.itemId]) + ' (جزء — باقي ' + money(left) + ')' : ' (كامل)';
    before[a.itemId] = num(before[a.itemId]) + num(a.amount);
    if (!only || only[a.itemId]) out.push(names[a.itemId] + ': ' + money(a.amount) + note);
  });
  var free = r2Calc(num(p.amount) - used);
  if (free > 0.009) out.push('لسه ما اتوزعش: ' + money(free));
  return out.join(' ، ');
}
/* كشف الحساب لعملية أو للكل (opId = 'all'). defer=true للفرونت: باقي الفاتورة اللي اتأجل يتحسب "لسه مخلصش" */
function statement(db, opId, defer) {
  var allOps = (db && db.ops) || [], allExtracts = (db && db.extracts) || [], allPayments = (db && db.payments) || [];
  var rates = (db && db.rates) || DEFAULT_RATES;
  var ops = allOps.filter(function (o) { return o && (opId === 'all' || o.id === opId); });
  var pk = packsOf(db), key = function (id) { return pk.alias[id] || id; };

  /* باقي الفاتورة المترحل. لو اتعمل بيه فاتورة بعدها يرجع للي خلص لوحده */
  var deferred = {};
  if (defer) ((db && db.invoices) || []).filter(function (i) { return i.type !== 'statement'; })
    .sort(function (a, b) { return String(a.id).localeCompare(String(b.id)); })
    .forEach(function (inv) {
      (inv.items || []).forEach(function (x) { var k = key(x.id); if (deferred[k]) deferred[k] = r2Calc(Math.max(0, deferred[k] - num(x.amount))); });
      if (!inv.visible) return;
      var now = {};
      (inv.deferred || []).forEach(function (d) { now[key(d.id)] = r2Calc((now[key(d.id)] || 0) + num(d.amount)); });
      Object.keys(now).forEach(function (k) { deferred[k] = now[k]; });
    });

  var paidBy = {}, bulkBy = {};
  allPayments.forEach(function (p) {
    (p.allocations || []).forEach(function (a) {
      if (!a) return;
      var id = key(a.itemId);
      paidBy[id] = r2Calc((paidBy[id] || 0) + num(a.amount));
      if (p.opId === 'bulk') bulkBy[id] = r2Calc((bulkBy[id] || 0) + num(a.amount));
    });
  });

  var partsBy = {};
  allPayments.slice().sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); }).forEach(function (p) {
    (p.allocations || []).forEach(function (a) { if (a && num(a.amount) > 0) (partsBy[key(a.itemId)] = partsBy[key(a.itemId)] || []).push({ date: p.date, amount: r2Calc(a.amount) }); });
  });
  var items = [], pending = [], inScope = {};
  function push(id, op, name, ready, readyKind, waiting, waitingKind, date, e, more) {
    var why = (more && more.why) || '', whyFront = (more && more.whyFront) || '';
    if (e && feeChoiceOf(e)) { why = [feeDiff(e, op), e.feeReason ? 'السبب: ' + e.feeReason : ''].filter(Boolean).join(' — '); if (e.feeReasonFront) whyFront = why; }
    inScope[id] = true;
    if (more && more.zero) {
      var row = { id: id, opId: op.id, opName: op.name, label: name + (readyKind || waitingKind ? ' — أتعاب ' + (readyKind || waitingKind) : ''), amount: 0, zero: true, date: more.done ? date : '', why: why, whyFront: whyFront, parts: [], paid: 0, bulkPaid: 0, remaining: 0 };
      (more.done ? items : pending).push(row);
      return;
    }
    var paid = paidBy[id] || 0, cut = Math.min(ready, deferred[id] || 0);
    ready = r2Calc(ready - cut); waiting = r2Calc(waiting + cut);
    if (ready > 0) items.push({ id: id, opId: op.id, opName: op.name, label: name + (readyKind ? ' — أتعاب ' + readyKind : ''), amount: ready, date: date, why: why, whyFront: whyFront, parts: partsBy[id] || [],
      paid: r2Calc(Math.min(paid, ready)), bulkPaid: r2Calc(Math.min(bulkBy[id] || 0, ready)), remaining: r2Calc(Math.max(0, ready - paid)) });
    var advance = r2Calc(Math.max(0, paid - ready));
    if (waiting > 0) pending.push({ id: id, opId: op.id, opName: op.name, label: name + (waitingKind || readyKind ? ' — أتعاب ' + (waitingKind || readyKind) : ''), amount: waiting, why: why, whyFront: whyFront, parts: ready > 0 ? [] : partsBy[id] || [],
      paid: r2Calc(Math.min(advance, waiting)), remaining: r2Calc(Math.max(0, waiting - advance)) });
  }
  ops.forEach(function (op) {
    var f = fileFee(op);
    var opened = fileDone(op);
    var openedOn = opened ? [op.fileSteps.opened.date, op.pricingMode === 'combined' ? op.fileSteps.labor.date : ''].sort().pop() : '';
    if (f > 0) push('file:' + op.id, op, 'رسوم فتح الملف', opened ? r2Calc(f) : 0, '', opened ? 0 : r2Calc(f), '', openedOn || '');
    var shownPack = {};
    allExtracts.filter(function (e) { return e && e.opId === op.id; }).sort(extOrder).forEach(function (e) {
      var k = pk.alias[e.id];
      if (k) {
        if (shownPack[k]) return;
        shownPack[k] = true;
        var i = packInfo(pk.packs[k]);
        push(k, op, i.label, i.done ? i.price : 0, '', i.done ? 0 : i.price, '', i.date, null, { why: i.why, whyFront: i.whyFront, zero: i.price <= 0, done: i.done });
        return;
      }
      var fee = extractFee(e, op);
      push(e.id, op, extLabel(e), fee.ready, fee.readyKind, r2Calc(fee.full - fee.ready), fee.pendingKind, doneDate(e), e, { zero: fee.zero, done: fee.done });
    });
  });

  var ids = ops.map(function (o) { return o.id; }), payments = [], unallocated = 0;
  var known = {};
  allOps.forEach(function (o) { known['file:' + o.id] = true; });
  allExtracts.forEach(function (e) { known[key(e.id)] = true; });
  allPayments.forEach(function (p) {
    if (!p) return;
    var share = r2Calc((p.allocations || []).reduce(function (t, a) { return a && inScope[key(a.itemId)] ? t + num(a.amount) : t; }, 0));
    var used = r2Calc((p.allocations || []).reduce(function (t, a) { return a && known[key(a.itemId)] ? t + num(a.amount) : t; }, 0));
    var free = r2Calc(Math.max(0, num(p.amount) - used));
    if (opId === 'all' || ids.indexOf(p.opId) >= 0) {
      /* دفعة العملية: لو جزء منها اتوزع على عملية تانية ما يتحسبش هنا */
      var mine = opId === 'all' ? num(p.amount) : r2Calc(share + free);
      payments.push(mine === num(p.amount) ? p : { id: p.id, opId: p.opId, date: p.date, amount: mine, note: p.note, shared: true });
      unallocated = r2Calc(unallocated + free);
    } else if (share > 0) payments.push({ id: p.id, opId: p.opId, date: p.date, amount: share, note: (p.note || '') + ' (من دفعة مجمعة)', shared: true });
  });

  payments = payments.map(function (p) {
    var src = allPayments.filter(function (x) { return x.id === p.id; })[0] || p, c = {};
    for (var k in p) c[k] = p[k];
    c.to = paymentTo(db, src, opId === 'all' ? null : inScope);
    return c;
  });
  var sum = function (a, k) { return r2Calc(a.reduce(function (t, i) { return t + num(i[k]); }, 0)); };
  var due = sum(items, 'amount'), paid = sum(payments, 'amount');
  return { items: items, pending: pending, pendingTotal: sum(pending, 'remaining'), payments: payments, due: due, paid: paid,
    bulkAllocated: sum(items, 'bulkPaid'), unallocated: unallocated, balance: r2Calc(due - paid) };
}
/* كشف حساب عن مدة: رصيد قبلها + الشغل اللي خلص فيها + الدفعات */
function periodStatement(db, opId, from, to) {
  var s = statement(db, opId, true); /* المترحل ما يظهرش في كشف الحساب لحد ما يتعمل بيه فاتورة */
  var inside = function (d) { return (!from || d >= from) && (!to || d <= to); };
  var before = function (d) { return !!from && d < from; };
  var total = function (a) { return r2Calc(a.reduce(function (t, i) { return t + num(i.amount); }, 0)); };
  var items = s.items.filter(function (i) { return inside(i.date || ''); }).sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
  var payments = s.payments.filter(function (p) { return inside(p.date || ''); }).sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
  var opening = r2Calc(total(s.items.filter(function (i) { return before(i.date || ''); })) - total(s.payments.filter(function (p) { return before(p.date || ''); })));
  return {
    items: items.map(function (i) { return { id: i.id, opId: i.opId, opName: i.opName, label: i.label, amount: i.amount, date: i.date || '', paid: i.paid, remaining: i.remaining, parts: i.parts, why: i.why, whyFront: i.whyFront, zero: !!i.zero }; }),
    payments: payments.map(function (p) { return { date: p.date || '', note: p.note || '', amount: num(p.amount), to: p.to || '' }; }),
    opening: opening, due: total(items), paid: total(payments), balance: r2Calc(opening + total(items) - total(payments))
  };
}
/* دفتر الحساب: كل شغل خلص وكل دفعة بالتاريخ، والرصيد بعد كل سطر */
function ledger(items, payments, opening) {
  var rows = items.map(function (i) { return { date: i.date || '', order: 0, text: i.opName + ' — ' + i.label, due: num(i.amount), paid: 0 }; })
    .concat(payments.map(function (p) { return { date: p.date || '', order: 1, text: (p.note || 'دفعة') + (p.to ? ' (' + p.to + ')' : ''), due: 0, paid: num(p.amount) }; }));
  rows.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)) || a.order - b.order; });
  var bal = num(opening);
  rows.forEach(function (r) { bal = r2Calc(bal + r.due - r.paid); r.balance = bal; });
  return rows;
}
