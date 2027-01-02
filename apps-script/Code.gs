// املا الثلاثة دول
var PROJECT_ID = 'mizaniya-4ec0f';
var API_KEY = 'AIzaSyAn-nXkRDfWNtrG7q0e4WuoqMkW0zh5XVc';
var OWNER_EMAIL = 'mmnnhhee2001@gmail.com';

/* شغّل الدالة دي مرة واحدة: بتعمل الشيت وتحدثه كل 5 دقايق */
function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('syncSheet').timeBased().everyMinutes(5).create();
  syncSheet();
}

function decode(v) {
  if ('mapValue' in v) return fields(v.mapValue.fields || {});
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decode);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('nullValue' in v) return null;
  return v[Object.keys(v)[0]];
}
function fields(f) { var o = {}; Object.keys(f).forEach(function (k) { o[k] = decode(f[k]); }); return o; }
function api(path) {
  var res = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/' + PROJECT_ID + '/databases/(default)/documents/' + path,
    { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'x-goog-user-project': PROJECT_ID }, muteHttpExceptions: true });
  if (res.getResponseCode() === 404) return null;
  if (res.getResponseCode() !== 200) throw new Error(res.getContentText());
  return JSON.parse(res.getContentText());
}
function list(col) {
  var out = [], token = '';
  do {
    var page = api(col + '?pageSize=300' + (token ? '&pageToken=' + encodeURIComponent(token) : ''));
    (page.documents || []).forEach(function (d) { var o = fields(d.fields || {}); o.id = d.name.split("/").pop(); out.push(o); });
    token = page.nextPageToken || '';
  } while (token);
  return out;
}

function writeTab(ss, name, rows) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clear(); sh.setRightToLeft(true);
  var width = Math.max.apply(null, rows.map(function (r) { return r.cells.length; }));
  var values = rows.map(function (r) {
    var c = r.cells.map(function (x) { return typeof x === 'string' && /^[=+\-@]/.test(x) ? "'" + x : x; });
    while (c.length < width) c.push('');
    return c;
  });
  var range = sh.getRange(1, 1, values.length, width);
  range.setValues(values).setFontSize(11).setVerticalAlignment('middle').setNumberFormat('#,##0.00');
  rows.forEach(function (r, i) {
    var row = sh.getRange(i + 1, 1, 1, width);
    if (r.style === 'title') row.setBackground('#893312').setFontColor('#ffffff').setFontWeight('bold').setFontSize(13);
    if (r.style === 'head') row.setBackground('#FDEAE4').setFontWeight('bold');
    if (r.style === 'total') row.setBackground('#DCFCE7').setFontWeight('bold');
  });
  sh.autoResizeColumns(1, width);
  for (var i = 1; i <= width; i++) sh.setColumnWidth(i, Math.max(110, sh.getColumnWidth(i) + 20));
}
function R(cells, style) { return { cells: cells, style: style }; }

/* كل 5 دقايق (احتياطي). ولما حاجة تتغير الموقع بيطلب 'sync' على طول */
function syncSheet() {
  try { autoBackup(); } catch (e) { console.log('النسخ التلقائي: ' + e); }
  try { ensureFolders(); } catch (e) { console.log('الفولدرات: ' + e); }
  writeSheet();
}
/* فولدر لكل عملية أول ما تتضاف، وفولدر «مستخلصات» جواه أول ما يتضاف مستخلص */
function ensureFolders() {
  var ops = list('ops'), extracts = list('extracts');
  if (!ops.length) return;
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var root = child(DriveApp.getRootFolder(), 'الميزانية'), byKey = {}, it = root.getFolders();
    while (it.hasNext()) { var f = it.next(); if (!f.isTrashed() && f.getDescription()) byKey[f.getDescription()] = f; }
    ops.forEach(function (op) {
      var folder = byKey[op.id];
      if (!folder) folder = folderFor([op.name], op.id);
      else if (folder.getName() !== clean(op.name)) folder.setName(clean(op.name));
      if (extracts.some(function (e) { return e.opId === op.id; })) child(folder, 'مستخلصات');
    });
  } finally { lock.releaseLock(); }
}
function writeSheet() {
  /* قفل لوحده عشان كتابة الشيت ما تعطلش رفع الملفات */
  var lock = LockService.getUserLock(); lock.waitLock(60000);
  var settings = api('settings/rates');
  var db = { ops: list('ops'), extracts: list('extracts'), payments: list('payments'), rates: settings ? fields(settings.fields).rates : DEFAULT_RATES };
  var ss = SpreadsheetApp.getActive();
  var stamp = 'آخر تحديث: ' + Utilities.formatDate(new Date(), 'Africa/Cairo', 'dd/MM/yyyy HH:mm') + ' — الشيت بيتكتب تلقائي، ما تعدلش فيه';

  var work = [R(['شغلي — المستخلصات'], 'title'), R([stamp])];
  var mine = [R(['حسابي — أتعابي والدفعات'], 'title'), R([stamp])];
  var ins = [R(['التأمينات والعمالة لكل عملية'], 'title'), R([stamp])];
  var sum = [R(['الحساب المجمع'], 'title'), R([stamp]), R(['العملية', 'عدد المستخلصات', 'قيمة المستخلصات', 'تأمينات اندفعت', 'عمالة اندفعت', 'أتعابي المستحقة', 'المدفوع لي', 'الباقي'], 'head')];
  var T = [0, 0, 0, 0, 0, 0];

  db.ops.forEach(function (op) {
    var ex = db.extracts.filter(function (e) { return e.opId === op.id; });
    var st = statement(db, op.id);
    var value = 0, ip = 0, lp = 0, ie = 0, le = 0;
    work.push(R([op.name + ' — ' + (op.location || '')], 'title'), R(['المستخلص', 'القيمة بدون ضريبة', 'شامل الضريبة', 'الحالة', 'أضافه', 'تاريخ الإضافة'], 'head'));
    ins.push(R([op.name + ' — ملف ' + (op.insNo || '—')], 'title'), R(['المستخلص', 'تأمينات (الحسبة)', 'تأمينات اندفعت', 'عمالة (الحسبة)', 'عمالة اندفعت', 'الحالة', 'زيادة وتسوية التأمينات', 'زيادة وتسوية العمالة'], 'head'));
    var si = {}, sl = {};
    settlement(op, db.extracts, db.rates, 'ins').forEach(function (r) { si[r.id] = excessText(r); });
    settlement(op, db.extracts, db.rates, 'labor').forEach(function (r) { sl[r.id] = excessText(r); });
    ex.forEach(function (e) {
      var x = estimates(e, op, db.rates);
      value += x.excl; ip += num(e.insPaid); lp += num(e.laborPaid); ie += x.ins; le += x.labor;
      work.push(R([extLabel(e), x.excl, x.incl, extractStatus(e).text, e.createdByName || '', String(e.createdAt || '').slice(0, 10)]));
      ins.push(R([extLabel(e), x.ins, num(e.insPaid), x.labor, num(e.laborPaid), extractStatus(e).text, si[e.id] || '', sl[e.id] || '']));
    });
    work.push(R(['الإجمالي', value], 'total'), R(['']));
    ins.push(R(['الإجمالي', ie, ip, le, lp], 'total'), R(['']));
    mine.push(R([op.name], 'title'), R(['البند', 'المستحق', 'اتدفع', 'الباقي'], 'head'));
    st.items.forEach(function (i) { mine.push(R([i.label, i.amount, i.paid, i.remaining])); }); st.pending.forEach(function (i) { mine.push(R([i.label + ' (لسه مخلصش)', i.amount, i.paid, i.remaining])); });
    var own = st.payments.reduce(function (s, p) { return s + num(p.amount); }, 0);
    mine.push(R(['إجمالي المستحق', st.due], 'total'), R(['']));
    sum.push(R([op.name, ex.length + '', value, ip, lp, st.due, own, st.due - own]));
    T[0] += ex.length; T[1] += value; T[2] += ip; T[3] += lp;
  });
  var all = statement(db, 'all');
  var bulk = db.payments.filter(function (p) { return p.opId === 'bulk'; }).reduce(function (s, p) { return s + num(p.amount); }, 0) - all.bulkAllocated;
  if (bulk > 0.009) sum.push(R(['دفعات مجمعة', '', '', '', '', '', bulk, -bulk]));
  sum.push(R(['الإجمالي', T[0] + '', T[1], T[2], T[3], all.due, all.paid, all.balance], 'total'));
  mine.push(R(['كل الدفعات'], 'title'), R(['التاريخ', 'العملية', 'ملاحظة', 'المبلغ'], 'head'));
  all.payments.forEach(function (p) {
    var op = db.ops.filter(function (o) { return o.id === p.opId; })[0];
    mine.push(R([p.date, op ? op.name : 'دفعة مجمعة', p.note, num(p.amount)]));
  });
  mine.push(R(['المدفوع', all.paid], 'total'), R(['الباقي ليّا', all.balance], 'total'));

  writeTab(ss, 'المجمع', sum);
  if (sum.length > 3) ss.getSheetByName('المجمع').getRange(4, 2, sum.length - 3, 1).setNumberFormat('0'); writeTab(ss, 'شغلي', work); writeTab(ss, 'حسابي', mine); writeTab(ss, 'التأمينات والعمالة', ins);
  SpreadsheetApp.flush();
  lock.releaseLock();
}

/* رفع المرفقات على Google Drive (للمستخدمين المسجلين بس) */
function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents);
    var user = whoIs(body.idToken);
    if (!user) return json({ error: 'سجل دخول تاني' });
    if (body.action === 'setPassword') return setPassword(user, body);
    if (body.action === 'ping') return json({ ok: true, v: 9 });
    if (body.action === 'sync') {
      if (!isOwnerUser(user)) {
        var me = api('users/' + user.localId), mine = me && fields(me.fields);
        if (!mine || mine.disabled) return json({ error: 'مالكش صلاحية' });
      }
      ensureFolders(); writeSheet();
      return json({ ok: true });
    }
    if (['backupNow', 'restoreFiles', 'getFile', 'listBackups', 'readBackup', 'writeBackup', 'deleteBackup', 'ensureTrigger'].indexOf(body.action) >= 0) {
      if (!isOwnerUser(user)) return json({ error: 'للمالك بس' });
      if (body.action === 'getFile') return getFile(body.id);
      if (body.action === 'listBackups') return json({ ok: true, list: listBackups() });
      if (body.action === 'readBackup') return json({ ok: true, content: backupFile(body.id).getBlob().getDataAsString() });
      if (body.action === 'writeBackup') return writeBackup(body.id, body.content);
      if (body.action === 'deleteBackup') { backupFile(body.id).setTrashed(true); pruneStore(); return json({ ok: true }); }
      if (body.action === 'ensureTrigger') return ensureTrigger();
      var done = body.action === 'backupNow' ? makeBackup() : organizeFiles(true);
      done.ok = true; return json(done);
    }
    if (body.action === 'trash' || body.action === 'rename' || body.action === 'place') return manageFile(user, body);
    if (body.action === 'trashFolder' || body.action === 'renameFolder') return manageFolder(user, body);
    if (String(user.email).toLowerCase() !== OWNER_EMAIL.toLowerCase()) {
      var doc = api('users/' + user.localId);
      var u = doc && fields(doc.fields);
      if (!u || u.disabled || !(u.perms.addExtract || u.perms.addOp || u.perms.edit)) return json({ error: 'مالكش صلاحية رفع' });
    }
    if (!/^(application\/pdf|image\/(png|jpeg|webp))$/.test(body.mime)) return json({ error: 'PDF أو صورة بس' });
    var lock = LockService.getScriptLock(); lock.waitLock(30000);
    var file;
    try {
      var folder = folderFor(body.folder || [], body.key);
      var ext = body.mime === 'application/pdf' ? '.pdf' : body.mime === 'image/png' ? '.png' : body.mime === 'image/webp' ? '.webp' : '.jpg';
      var name = freeName(folder, clean(body.base || String(body.name).replace(/\.[^.]+$/, '')), ext);
      file = folder.createFile(Utilities.newBlob(Utilities.base64Decode(body.base64), body.mime, name));
    } finally { lock.releaseLock(); }
    file.setDescription(user.localId);
    if (body.was && isOwnerUser(user)) tagCopy(storeIndex()[body.was], file.getId());
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return json({ url: 'https://drive.google.com/file/d/' + file.getId() + '/view', name: file.getName() });
  } catch (err) { return json({ error: String(err) }); }
}
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function whoIs(idToken) {
  if (!idToken) return null;
  var res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + API_KEY,
    { method: 'post', contentType: 'application/json', payload: JSON.stringify({ idToken: idToken }), muteHttpExceptions: true });
  return (JSON.parse(res.getContentText()).users || [])[0] || null;
}
function isOwnerUser(user) { return String(user.email).toLowerCase() === OWNER_EMAIL.toLowerCase(); }

/* المالك بس: كلمة سر جديدة لأي موظف */
function setPassword(user, body) {
  if (!isOwnerUser(user)) return json({ error: 'للمالك بس' });
  if (String(body.password || '').length < 6) return json({ error: 'كلمة السر 6 حروف على الأقل' });
  if (!api('users/' + encodeURIComponent(body.uid))) return json({ error: 'الحساب مش موجود' });
  var res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/projects/' + PROJECT_ID + '/accounts:update', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'x-goog-user-project': PROJECT_ID },
    payload: JSON.stringify({ localId: body.uid, password: body.password }) });
  return res.getResponseCode() === 200 ? json({ ok: true }) : json({ error: res.getContentText().slice(0, 200) });
}

/* ---------- ترتيب الفولدرات: الميزانية / اسم العملية / المستخلص ---------- */
function clean(s) { return String(s).replace(/[\/\\]/g, '-').trim().slice(0, 100) || 'ملف'; }
function child(parent, name) {
  var it = parent.getFoldersByName(name);
  while (it.hasNext()) { var f = it.next(); if (!f.isTrashed()) return f; }
  return parent.createFolder(name);
}
/* فولدر العقد متعلّم برقم العقد (في الوصف)، فلو اسمه اتغير يتسمى من جديد بدل ما يتعمل واحد تاني */
function opFolders(root, name, key) {
  var out = [], all = root.getFolders();
  while (all.hasNext()) {
    var f = all.next(), d = f.getDescription();
    if (f.isTrashed()) continue;
    if (key && d === key) out.unshift(f);
    else if (name && f.getName() === name && (!key || !d)) out.push(f);
  }
  return out;
}
function folderFor(parts, key) {
  var folder = child(DriveApp.getRootFolder(), 'الميزانية');
  parts = parts.filter(function (p) { return p; }).map(clean);
  if (!parts.length) return folder;
  var op = opFolders(folder, parts[0], key)[0] || folder.createFolder(parts[0]);
  if (key && !op.getDescription()) op.setDescription(key);
  if (op.getName() !== parts[0]) op.setName(parts[0]);
  parts.slice(1).forEach(function (p) { op = child(op, p); });
  return op;
}
/* شهادة تأمينات، وبعدها شهادة تأمينات 2 و3 */
function freeName(folder, base, ext) {
  var taken = {}, it = folder.getFiles();
  while (it.hasNext()) taken[it.next().getName().replace(/\.[^.]+$/, '')] = true;
  var name = base, n = 2;
  while (taken[name]) name = base + ' (' + n++ + ')';
  return name + ext;
}

/* هل الملف ده من ملفات الموقع؟ */
function ours(file) {
  var queue = [], it = file.getParents(), depth = 0;
  while (it.hasNext()) queue.push(it.next());
  while (queue.length && depth++ < 10) {
    var f = queue.shift(), n = f.getName();
    if (n === 'الميزانية' || n === 'مرفقات الميزانية') return true;
    var up = f.getParents(); while (up.hasNext()) queue.push(up.next());
  }
  return false;
}
/* مسح أو تغيير اسم: المالك، أو اللي رفع الملف، أو موظف معاه صلاحية التعديل */
function manageFile(user, body) {
  var file = DriveApp.getFileById(body.id);
  if (!ours(file)) return json({ error: 'الملف مش تبع الموقع' });
  if (!isOwnerUser(user) && file.getDescription() !== user.localId) {
    var doc = api('users/' + user.localId), u = doc && fields(doc.fields);
    if (!u || u.disabled || !u.perms.edit) return json({ error: 'مالكش صلاحية' });
  }
  if (body.action === 'trash') { file.setTrashed(true); return json({ ok: true }); }
  if (body.action === 'place') return placeFile(file, body);
  var ext = (file.getName().match(/\.[^.]+$/) || [''])[0], base = clean(body.base);
  if (file.getName().replace(/\.[^.]+$/, '') !== base) file.setName(freeName(file.getParents().next(), base, ext));
  return json({ ok: true, name: file.getName() });
}

/* ينقل الملف لفولدره ويسميه */
function placeFile(file, body) {
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var folder = folderFor(body.folder || [], body.key), parents = file.getParents();
    var here = parents.hasNext() && parents.next().getId() === folder.getId();
    var ext = (file.getName().match(/\.[^.]+$/) || [''])[0], base = clean(body.base);
    var named = file.getName().replace(/( \(\d+\))?\.[^.]+$/, '') === base;
    if (!here || !named) file.setName(freeName(folder, base, ext));
    if (!here) file.moveTo(folder);
    return json({ ok: true, name: file.getName() });
  } finally { lock.releaseLock(); }
}
/* فولدر العقد: يتمسح لما العقد يتمسح (للمالك)، ويتسمى من جديد لما اسمه يتغير */
function manageFolder(user, body) {
  if (!isOwnerUser(user)) {
    var doc = api('users/' + user.localId), u = doc && fields(doc.fields);
    if (body.action === 'trashFolder' || !u || u.disabled || !u.perms.edit) return json({ error: 'مالكش صلاحية' });
  }
  if (!body.name && !body.key) return json({ error: 'اسم العقد فاضي' });
  var root = child(DriveApp.getRootFolder(), 'الميزانية');
  var found = opFolders(root, body.name ? clean(body.name) : '', body.key);
  if (body.action === 'trashFolder') found.forEach(function (f) { f.setTrashed(true); });
  else if (body.to && found[0]) { found[0].setName(clean(body.to)); if (body.key) found[0].setDescription(body.key); }
  return json({ ok: true });
}

/* شغلها مرة واحدة: بتنقل المرفقات القديمة للفولدرات الجديدة (اللينكات بتفضل شغالة) */
function organizeFiles(useCopies) {
  var ops = {}, restored = 0, copied = 0, missing = [], map = {}, store = useCopies === true ? storeIndex() : null;
  function move(att, parts, base, key) {
    var id = String(att.url || '').match(/[-\w]{25,}/);
    if (!id) return;
    try {
      var file = DriveApp.getFileById(id[0]);
      if (file.isTrashed()) { file.setTrashed(false); restored++; }
      var folder = folderFor(parts, key), parents = file.getParents();
      var here = parents.hasNext() && parents.next().getId() === folder.getId();
      var ext = (file.getName().match(/\.[^.]+$/) || [''])[0];
      var named = file.getName().replace(/( \(\d+\))?\.[^.]+$/, '') === clean(base);
      if (here && named) return;
      if (!named) file.setName(freeName(folder, clean(base), ext));
      if (!here) file.moveTo(folder);
    } catch (e) { console.log(e); fromStore(id[0], parts, base, key); }
  }
  /* الملف اتمسح نهائي: نرجعه من نسخ الدرايف بلينك جديد */
  function fromStore(id, parts, base, key) {
    if (!store || map[id] || missing.indexOf(id) >= 0) return;
    var copy = store[id];
    if (!copy) { missing.push(id); return; }
    var used = String(copy.getDescription()).split(',').slice(1); /* رجع قبل كده بلينك جديد؟ */
    for (var i = used.length - 1; i >= 0; i--) {
      try { var had = DriveApp.getFileById(used[i]); had.setTrashed(false); had.moveTo(folderFor(parts, key)); map[id] = 'https://drive.google.com/file/d/' + had.getId() + '/view'; restored++; return; }
      catch (e) { console.log(e); }
    }
    var folder = folderFor(parts, key), ext = (copy.getName().match(/\.[^.]+$/) || [''])[0];
    var file = copy.makeCopy(freeName(folder, clean(base), ext), folder);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    tagCopy(copy, file.getId());
    map[id] = 'https://drive.google.com/file/d/' + file.getId() + '/view';
    copied++;
  }
  list('ops').forEach(function (o) {
    ops[o.id] = o.name;
    (o.docFiles || []).forEach(function (d) { move(d, [o.name], d.title || 'عقد', o.id); });
  });
  list('extracts').forEach(function (e) {
    if (!ops[e.opId]) return;
    (e.attachments || []).forEach(function (a) { move(a, [ops[e.opId], subFolder(a.kind)], a.title || fileBase(a.kind, e), e.opId); });
  });
  list('requests').forEach(function (r) {
    var p = r.status === 'pending' && r.payload;
    if (!p) return;
    (p.docFiles || []).forEach(function (d) { move(d, [ops[p.id] || p.name], d.title || 'عقد', p.id); });
    if (ops[p.opId]) (p.attachments || []).forEach(function (a) { move(a, [ops[p.opId], subFolder(a.kind)], a.title || fileBase(a.kind, p), p.opId); });
  });
  removeEmpty(child(DriveApp.getRootFolder(), 'الميزانية'), ops);
  ensureFolders();
  return { restored: restored, copied: copied, missing: missing, map: map };
}

/* ---------- النسخ الاحتياطي على الدرايف ---------- */
/* نسخ الملفات: كل ملف مرة واحدة، ومكتوب في وصفه رقم الأصل. محدش بيمسحها من الموقع */
function fileStore() { return child(child(DriveApp.getRootFolder(), 'نسخ الميزانية'), 'ملفات'); }
function storeIndex() {
  var index = {}, it = fileStore().getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (!f.isTrashed()) String(f.getDescription() || '').split(',').forEach(function (id) { if (id) index[id] = f; });
  }
  return index;
}
function tagCopy(copy, id) { if (copy) copy.setDescription(copy.getDescription() + ',' + id); }
function fileIds(data) {
  var ids = [];
  function take(x) {
    ((x && x.docFiles) || []).concat((x && x.attachments) || []).forEach(function (a) {
      var m = String(a.url || '').match(/[-\w]{25,}/);
      if (m && ids.indexOf(m[0]) < 0) ids.push(m[0]);
    });
  }
  (data.ops || []).forEach(take);
  (data.extracts || []).forEach(take);
  (data.requests || []).forEach(function (r) { if (r.status === 'pending') take(r.payload); });
  return ids;
}
function backupFiles(data) {
  var index = storeIndex(), store = fileStore(), start = Date.now(), files = [], left = 0;
  fileIds(data).forEach(function (id) {
    var copy = index[id];
    if (!copy) {
      if (Date.now() - start > 270000) { left++; return; } /* Apps Script بيقف بعد 6 دقايق */
      try { var file = DriveApp.getFileById(id); copy = file.makeCopy(file.getName(), store); copy.setDescription(id); }
      catch (e) { console.log(e); return; }
    }
    files.push({ id: id, name: copy.getName() });
  });
  return { files: files, left: left };
}
/* آخر نسخة قبل دي، عشان نعرف إيه زاد وإيه اتشال */
function lastFiles(folder) {
  var newest = null, it = folder.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (f.getName().indexOf('mizaniya-backup-') === 0 && !f.isTrashed() && (!newest || f.getDateCreated() > newest.getDateCreated())) newest = f;
  }
  try { return newest ? (JSON.parse(newest.getBlob().getDataAsString()).files || []).map(function (x) { return x.id; }) : []; }
  catch (e) { return []; }
}
function getFile(id) {
  var file;
  try { file = DriveApp.getFileById(id); if (!ours(file)) return json({ error: 'الملف مش تبع الموقع' }); }
  catch (e) { file = storeIndex()[id]; }
  if (!file) return json({ error: 'الملف مش موجود' });
  var blob = file.getBlob();
  return json({ ok: true, name: file.getName(), base64: Utilities.base64Encode(blob.getBytes()) });
}
function backupFolder() { return child(DriveApp.getRootFolder(), 'نسخ الميزانية'); }
function allBackups() {
  var out = [], it = backupFolder().getFiles();
  while (it.hasNext()) { var f = it.next(); if (f.getName().indexOf('mizaniya-backup-') === 0 && !f.isTrashed()) out.push(f); }
  return out;
}
function listBackups() {
  return allBackups().sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); }).map(function (f) {
    return { id: f.getId(), name: f.getName(), at: new Date(f.getDateCreated()).toISOString(), note: f.getDescription() || '' };
  });
}
function backupFile(id) {
  var found = allBackups().filter(function (f) { return f.getId() === id; })[0];
  if (!found) throw new Error('النسخة مش موجودة');
  return found;
}
function summary(data, files) {
  return 'عمليات ' + (data.ops || []).length + ' · مستخلصات ' + (data.extracts || []).length + ' · دفعات ' + (data.payments || []).length + ' · ملفات ' + files;
}
function writeBackup(id, content) {
  var b = JSON.parse(content);
  if (b.app !== 'mizaniya' || !b.data) return json({ error: 'ده مش ملف نسخة' });
  var file = backupFile(id);
  file.setContent(content);
  file.setDescription(summary(b.data, fileIds(b.data).length));
  pruneStore();
  return json({ ok: true });
}
/* نسخة الملف تتمسح بس لو مبقتش في أي نسخة ولا على الموقع */
function pruneStore() {
  var keep = {}, mark = function (data) { fileIds(data).forEach(function (id) { keep[id] = true; }); };
  try { allBackups().forEach(function (f) { mark(JSON.parse(f.getBlob().getDataAsString()).data); }); }
  catch (e) { console.log(e); return; } /* نسخة مش مقروءة: ما نمسحش حاجة */
  mark({ ops: list('ops'), extracts: list('extracts'), requests: list('requests') });
  var it = fileStore().getFiles();
  while (it.hasNext()) {
    var copy = it.next();
    if (!String(copy.getDescription() || '').split(',').some(function (id) { return keep[id]; })) copy.setTrashed(true);
  }
}
/* التشغيل التلقائي: مع تحديث الشيت كل 5 دقايق، من غير ما حد يفتح الموقع */
function ensureTrigger() {
  var has = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'syncSheet'; });
  if (!has) ScriptApp.newTrigger('syncSheet').timeBased().everyMinutes(5).create();
  return json({ ok: true });
}
function makeBackup(onlyIfChanged) {
  var data = {};
  ['ops', 'extracts', 'payments', 'invoices', 'requests', 'users', 'log'].forEach(function (k) { data[k] = list(k); });
  var rates = api('settings/rates'), logConfig = api('settings/logConfig'), front = api('settings/front');
  if (rates) data.rates = fields(rates.fields).rates;
  if (logConfig) data.logConfig = fields(logConfig.fields || {});
  if (front) data.front = fields(front.fields || {});
  var folder = backupFolder();
  /* لو مفيش أي تعديل من آخر نسخة، التلقائي ما يكررهاش */
  var same = {}; for (var k in data) if (k !== 'log') same[k] = data[k];
  var sig = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(same), Utilities.Charset.UTF_8).join(',');
  var props = PropertiesService.getScriptProperties();
  if (onlyIfChanged && props.getProperty('lastSig') === sig && allBackups().length) return null;
  var before = lastFiles(folder), saved = backupFiles(data);
  var now = saved.files.map(function (x) { return x.id; });
  var prefix = 'mizaniya-backup-' + Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy-MM-dd') + '-';
  var n = 0, files = folder.getFiles();
  while (files.hasNext()) if (files.next().getName().indexOf(prefix) === 0) n++;
  var name = prefix + (n + 1) + '.json';
  folder.createFile(Utilities.newBlob(JSON.stringify({ app: 'mizaniya', at: new Date().toISOString(), data: data, files: saved.files }), 'application/json', name))
    .setDescription(summary(data, now.length));
  if (!saved.left) props.setProperty('lastSig', sig);
  return { name: name, total: now.length, left: saved.left,
    added: now.filter(function (id) { return before.indexOf(id) < 0; }).length,
    removed: before.filter(function (id) { return now.indexOf(id) < 0; }).length };
}
/* بتتنده مع تحديث الشيت كل 5 دقايق، وتعمل نسخة لما ييجي ميعادها */
function autoBackup() {
  var doc = api('settings/autoBackup');
  if (!doc) return;
  var c = fields(doc.fields || {});
  if (!c.freq || c.freq === 'off') return;
  var now = new Date(), at = function (p) { return Utilities.formatDate(now, 'Africa/Cairo', p); };
  var day = at('yyyy-MM-dd'), hour = Number(at('H')), slot;
  if (c.freq === 'daily') {
    var passed = (c.hours || []).map(Number).filter(function (h) { return h <= hour; });
    if (!passed.length) return;
    slot = day + ' ' + Math.max.apply(null, passed);
  } else {
    var today = c.freq === 'weekly' ? (c.weekdays || []).map(Number).indexOf(Number(at('u')) % 7) >= 0 : (c.days || []).map(Number).indexOf(Number(at('d'))) >= 0;
    if (!today || hour < Number(c.hour || 0)) return;
    slot = day;
  }
  var props = PropertiesService.getScriptProperties(), last = props.getProperty('lastBackup');
  if (last === slot) return;
  props.setProperty('lastBackup', slot); /* قبل النسخ، عشان التحديث اللي بعده ما يبدأش نسخة تانية */
  try { makeBackup(true); } catch (e) { props.setProperty('lastBackup', last || ''); throw e; }
}

function hasLive(it) { while (it.hasNext()) if (!it.next().isTrashed()) return true; return false; }
/* فولدرات فاضية (زي فولدر الاسم القديم) تروح سلة المهملات */
function removeEmpty(folder, live) {
  var subs = folder.getFolders();
  while (subs.hasNext()) { var s = subs.next(); removeEmpty(s, live); if (!(live && live[s.getDescription()]) && !hasLive(s.getFiles()) && !hasLive(s.getFolders())) s.setTrashed(true); }
}

/* شغلها بإيدك: أي ملف في فولدرات الموقع مبقاش موجود على الموقع يروح سلة المهملات */
function cleanDrive() {
  var used = {}, count = 0;
  function mark(x) {
    ((x && x.attachments) || []).concat((x && x.docFiles) || []).forEach(function (a) {
      var id = String(a.url || '').match(/[-\w]{25,}/);
      if (id) { used[id[0]] = true; count++; }
    });
  }
  list('ops').forEach(mark);
  list('extracts').forEach(mark);
  list('requests').forEach(function (r) { if (r.status === 'pending') mark(r.payload); });
  if (!count) { console.log('مفيش ولا ملف مسجل على الموقع، فمش همسح حاجة. راجع الأول.'); return; }
  var trashed = 0;
  function walk(folder) {
    var files = folder.getFiles();
    while (files.hasNext()) { var f = files.next(); if (!used[f.getId()]) { console.log('اتمسح: ' + f.getName()); f.setTrashed(true); trashed++; } }
    var subs = folder.getFolders();
    while (subs.hasNext()) walk(subs.next());
  }
  ['الميزانية', 'مرفقات الميزانية'].forEach(function (name) {
    var it = DriveApp.getFoldersByName(name);
    while (it.hasNext()) walk(it.next());
  });
  console.log('راح سلة المهملات: ' + trashed);
}
