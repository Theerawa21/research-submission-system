/* Deploy as a NEW standalone Apps Script project. Never paste over the old project. */
function doGet(e) {
  var props = PropertiesService.getScriptProperties();
  var origin = props.getProperty('APP_ORIGIN') || 'https://theerawa21.github.io';
  var channel = (e && e.parameter && e.parameter.channel) || '';
  demand_(/^[a-f0-9-]{36}$/.test(channel), 'กรุณาเปิดระบบผ่านหน้าเว็บไซต์');
  var template = HtmlService.createTemplateFromFile('Bridge');
  template.originJson = JSON.stringify(origin); template.channelJson = JSON.stringify(channel);
  return template.evaluate().setTitle('Research service').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** Editor-only setup. Existing IDs are preserved; never touches the source spreadsheet. */
function setupNewSystem_() {
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('SPREADSHEET_ID')) p.setProperty('SPREADSHEET_ID', SpreadsheetApp.create('ระบบส่งงานวิจัย — ฐานข้อมูลใหม่').getId());
  if (!p.getProperty('ROOT_FOLDER_ID')) p.setProperty('ROOT_FOLDER_ID', DriveApp.createFolder('ระบบส่งงานวิจัย — ไฟล์ส่วนตัว').getId());
  if (!p.getProperty('PEPPER')) p.setProperty('PEPPER', Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid());
  if (!p.getProperty('APP_ORIGIN')) p.setProperty('APP_ORIGIN', 'https://theerawa21.github.io');
  var book = db_();
  ['Users', 'Sessions', 'Submissions', 'Evaluations', 'Settings'].forEach(function (name) {
    var sheet = book.getSheetByName(name) || book.insertSheet(name);
    if (!sheet.getLastRow()) sheet.appendRow(['id', 'data']);
    sheet.setFrozenRows(1);
  });
  if (!find_('Settings', 'rubric')) save_('Settings', { id: 'rubric', labels: DEFAULT_RUBRIC_ });
  console.log('Database: https://docs.google.com/spreadsheets/d/' + p.getProperty('SPREADSHEET_ID'));
}

/** Set ADMIN_USERNAME in Script Properties after registering, then run this in the editor. */
function promoteConfiguredAdmin_() {
  var username = username_(PropertiesService.getScriptProperties().getProperty('ADMIN_USERNAME'));
  var user = all_('Users').filter(function (u) { return u.username === username; })[0];
  demand_(user, 'กรุณาสมัครบัญชีบนหน้าเว็บไซต์ก่อน'); user.role = 'admin'; save_('Users', user);
}

function api(request) {
  var lock = LockService.getScriptLock(); var held = false;
  try {
    demand_(request && typeof request.action === 'string', 'คำขอไม่ถูกต้อง');
    demand_(PropertiesService.getScriptProperties().getProperty('PEPPER'), 'ยังไม่ได้ติดตั้งฐานข้อมูล');
    lock.waitLock(30000); held = true;
    var action = request.action; var data = request.data || {};
    if (action === 'health') return { ok: true, data: { ready: true, subjects: SUBJECTS_ } };
    if (action === 'salt') {
      rate_('salt-global', 300, 600);
      var address = username_(data.username); var account = all_('Users').filter(function (u) { return u.username === address; })[0];
      var listed = typeof staffAccount_ === 'function' && staffAccount_(address);
      return { ok: true, data: { salt: account ? account.salt : listed ? staffLoginConfig_().salt : hmac_('decoy:' + address).slice(0, 32) } };
    }
    if (action === 'register') return { ok: true, data: register_(data) };
    if (action === 'login') return { ok: true, data: login_(data) };
    var user = authenticate_(request.token);
    if (action === 'logout') { var session = find_('Sessions', hash_(request.token)); if (session) { session.expiresAt = 0; save_('Sessions', session); } return { ok: true, data: true }; }
    if (action === 'me') return { ok: true, data: publicUser_(user) };
    if (action === 'list') return { ok: true, data: all_('Submissions').filter(function (job) { return canRead_(user, job); }).map(function (job) { return publicSubmission_(user, job); }) };
    if (action === 'submit' || action === 'revise') return { ok: true, data: submit_(user, data, action === 'revise') };
    if (action === 'download') return { ok: true, data: download_(user, data) };
    if (action === 'review') return { ok: true, data: review_(user, data) };
    demand_(user.role === 'admin', 'คุณไม่มีสิทธิ์ดำเนินการนี้');
    if (action === 'users') return { ok: true, data: all_('Users').map(publicUser_) };
    if (action === 'assign') return { ok: true, data: assign_(user, data) };
    if (action === 'publish') return { ok: true, data: publish_(user, data) };
    if (action === 'reopen') {
      var job = job_(data.id); unchanged_(job, data); demand_(job.review && job.review.version === job.version, 'ยังไม่มีผลประเมิน');
      job.review.final = false; job.published = false; job.status = 'อยู่ระหว่างประเมิน';
      history_(job, 'ผู้ดูแลเปิดให้แก้ไขผลประเมิน'); save_('Submissions', job); return { ok: true, data: publicSubmission_(user, job) };
    }
    if (action === 'setRole') {
      demand_(data.role === 'reviewer' || data.role === 'author', 'รองรับบทบาทผู้ส่งงานหรือผู้ประเมิน');
      var target = find_('Users', data.id); demand_(target && target.role !== 'admin', 'ไม่สามารถเปลี่ยนสิทธิ์บัญชีนี้');
      target.role = data.role; save_('Users', target); return { ok: true, data: publicUser_(target) };
    }
    if (action === 'resetAccount') {
      var target = find_('Users', data.id); demand_(target && target.role !== 'admin', 'บัญชีผู้ดูแลต้องกู้คืนผ่านเจ้าของ Apps Script');
      validateCredential_(data); target.salt = data.salt; target.credentialHash = hmac_(data.verifier); target.authVersion = (target.authVersion || 0) + 1;
      save_('Users', target); return { ok: true, data: true };
    }
    if (action === 'rubric') {
      demand_(Array.isArray(data.labels) && data.labels.length === 10 && data.labels.every(function (s) { return typeof s === 'string' && s.trim().length > 0 && s.length <= 150; }), 'ระบุเกณฑ์ให้ครบ 10 ข้อ');
      save_('Settings', { id: 'rubric', labels: data.labels.map(function (s) { return s.trim(); }) }); return { ok: true, data: true };
    }
    if (action === 'getRubric') return { ok: true, data: rubric_() };
    throw new Error('ไม่พบคำสั่งที่ร้องขอ');
  } catch (error) { return { ok: false, error: String(error.message || 'ระบบขัดข้อง กรุณาลองใหม่').slice(0, 350) }; }
  finally { if (held) lock.releaseLock(); }
}

function db_() { return SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID')); }
function all_(name) { return db_().getSheetByName(name).getDataRange().getValues().slice(1).filter(function (r) { return r[0] && r[1]; }).map(function (r) { return JSON.parse(r[1]); }); }
function find_(name, id) { return all_(name).filter(function (r) { return r.id === id; })[0] || null; }
function save_(name, record) {
  var sheet = db_().getSheetByName(name); var rows = sheet.getDataRange().getValues(); var at = rows.findIndex(function (r) { return r[0] === record.id; });
  var json = JSON.stringify(record); demand_(json.length < 49000, 'ข้อมูลรายการนี้มีขนาดเกินขีดจำกัด กรุณาติดต่อผู้ดูแล');
  if (at < 0) sheet.appendRow([record.id, json]); else sheet.getRange(at + 1, 1, 1, 2).setValues([[record.id, json]]);
}
function hex_(bytes) { return bytes.map(function (n) { return ('0' + ((n + 256) % 256).toString(16)).slice(-2); }).join(''); }
function hash_(text) { return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8)); }
function hmac_(text) { return hex_(Utilities.computeHmacSha256Signature(text, PropertiesService.getScriptProperties().getProperty('PEPPER'), Utilities.Charset.UTF_8)); }
function equal_(a, b) { if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false; var mismatch = 0; for (var i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i); return mismatch === 0; }
function rate_(key, max, seconds) {
  var cache = CacheService.getScriptCache(); var name = 'rate:' + hash_(key); var state = JSON.parse(cache.get(name) || 'null'); var now = Date.now();
  if (!state || state.until < now) state = { count: 0, until: now + seconds * 1000 };
  demand_(state.count < max, 'มีคำขอมากเกินไป กรุณารอสักครู่แล้วลองใหม่'); state.count++; cache.put(name, JSON.stringify(state), seconds);
}
function validateCredential_(data) { demand_(/^[a-f0-9]{32}$/.test(data.salt || '') && /^[a-f0-9]{64}$/.test(data.verifier || ''), 'ข้อมูลรหัสผ่านไม่ถูกต้อง'); }
function register_(data) {
  rate_('register-global', 30, 3600); var address = username_(data.username); validateCredential_(data);
  demand_(!/^staff-\d+$/.test(address), 'รายชื่อนี้เตรียมไว้แล้ว กรุณาเลือกชื่อและเข้าสู่ระบบ');
  demand_(cleanText_(data.name, 150), 'กรุณาระบุชื่อ');
  demand_(!all_('Users').some(function (u) { return u.username === address; }), 'ไม่สามารถสมัครด้วยชื่อผู้ใช้นี้ได้ กรุณาเข้าสู่ระบบหรือติดต่อผู้ดูแล');
  var user = { id: Utilities.getUuid(), name: cleanText_(data.name, 150), username: address, role: 'author', salt: data.salt, credentialHash: hmac_(data.verifier), authVersion: 1, createdAt: new Date().toISOString() };
  save_('Users', user); return session_(user);
}
function login_(data) {
  var address = username_(data.username); rate_('login-global', 200, 900); rate_('login:' + address, 8, 900);
  demand_(/^[a-f0-9]{64}$/.test(data.verifier || ''), 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
  var user = all_('Users').filter(function (u) { return u.username === address; })[0];
  if (!user && typeof staffAccount_ === 'function') {
    var listed = staffAccount_(address);
    var staffConfig = listed ? staffLoginConfig_() : null;
    if (listed && equal_(data.verifier, staffConfig.verifier)) {
      user = { id: Utilities.getUuid(), name: listed.name, username: address, role: 'author', salt: staffConfig.salt, credentialHash: hmac_(data.verifier), authVersion: 1, createdAt: new Date().toISOString() };
      save_('Users', user);
    }
  }
  var incoming = hmac_(data.verifier); demand_(user && equal_(incoming, user.credentialHash), 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
  CacheService.getScriptCache().remove('rate:' + hash_('login:' + address)); return session_(user);
}
function session_(user) {
  var token = Utilities.getUuid() + Utilities.getUuid(); var expiresAt = Date.now() + 8 * 60 * 60 * 1000;
  save_('Sessions', { id: hash_(token), userId: user.id, authVersion: user.authVersion, expiresAt: expiresAt });
  return { token: token, expiresAt: expiresAt, user: publicUser_(user) };
}
function authenticate_(token) {
  demand_(typeof token === 'string' && /^[a-f0-9-]{72}$/.test(token), 'กรุณาเข้าสู่ระบบอีกครั้ง');
  var session = find_('Sessions', hash_(token)); demand_(session && session.expiresAt > Date.now(), 'กรุณาเข้าสู่ระบบอีกครั้ง');
  var user = find_('Users', session.userId); demand_(user && user.authVersion === session.authVersion, 'กรุณาเข้าสู่ระบบอีกครั้ง'); return user;
}
function rubric_() { var settings = find_('Settings', 'rubric'); return settings ? settings.labels : DEFAULT_RUBRIC_; }
function job_(id) { var job = find_('Submissions', id); demand_(job, 'ไม่พบงานวิจัย'); return job; }
function unchanged_(job, data) { demand_(data.expectedVersion === job.version && data.expectedReviewId === (job.review ? job.review.id : null), 'ข้อมูลเปลี่ยนแล้ว กรุณาโหลดรายละเอียดล่าสุดก่อนดำเนินการ'); }
function history_(job, text) { job.updatedAt = new Date().toISOString(); job.history = (job.history || []).concat([{ at: job.updatedAt, text: text }]).slice(-150); }
function submit_(user, data, revision) {
  demand_(user.role === 'author', 'บัญชีนี้ไม่ได้ใช้ส่งงานวิจัย');
  demand_(typeof data.requestId === 'string' && /^[a-zA-Z0-9-]{8,80}$/.test(data.requestId), 'รหัสคำขอไม่ถูกต้อง');
  validateSubmission_(data);
  var fingerprint = hash_(JSON.stringify({ name: data.name, title: data.title, subject: data.subject, file: data.file }));
  var existing = all_('Submissions').filter(function (j) { return j.ownerId === user.id && (j.requests || []).some(function (r) { return r.id === data.requestId; }); })[0];
  if (existing) {
    var previous = existing.requests.filter(function (r) { return r.id === data.requestId; })[0];
    demand_(previous.fingerprint === fingerprint && (!revision || data.id === existing.id), 'รหัสคำขอซ้ำกับข้อมูลอื่น กรุณาเริ่มส่งใหม่'); return publicSubmission_(user, existing);
  }
  var job = revision ? job_(data.id) : null;
  if (revision) {
    demand_(job.ownerId === user.id && job.status === 'ต้องแก้ไข' && job.published, 'งานนี้ยังไม่เปิดให้ส่งฉบับแก้ไข');
    demand_(job.version === data.expectedVersion, 'งานถูกเปลี่ยนแล้ว กรุณาโหลดรายการใหม่'); demand_(job.versions.length < 50, 'งานนี้มีฉบับแก้ไขถึงขีดจำกัดแล้ว');
  }
  var bytes = Utilities.base64Decode(data.file.base64); demand_(bytes.length <= 10485760, 'ไฟล์ต้องมีขนาดไม่เกิน 10 MB');
  demand_(bytes.length >= 5 && bytes[0] === 37 && bytes[1] === 80 && bytes[2] === 68 && bytes[3] === 70 && bytes[4] === 45, 'เนื้อหาไฟล์ไม่ใช่ PDF');
  var now = new Date().toISOString(); var id = job ? job.id : 'R-' + Utilities.getUuid().slice(0, 8).toUpperCase() + '-' + Utilities.getUuid().slice(0,4).toUpperCase();
  var version = job ? job.version + 1 : 1;
  var filename = id + '-v' + version + '.pdf';
  var file = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('ROOT_FOLDER_ID')).createFile(Utilities.newBlob(bytes, 'application/pdf', filename));
  try {
    if (!job) job = { id: id, ownerId: user.id, reviewerId: null, createdAt: now, versions: [], requests: [], history: [], rubric: rubric_() };
    job.name = cleanText_(data.name, 150); job.subject = data.subject; job.title = cleanText_(data.title, 400); job.version = version;
    job.versions.push({ version: version, fileId: file.getId(), name: filename, createdAt: now });
    job.requests.push({ id: data.requestId, fingerprint: fingerprint }); job.review = null; job.published = false;
    job.status = job.reviewerId ? 'อยู่ระหว่างประเมิน' : 'รับงานแล้ว'; history_(job, revision ? 'ส่งฉบับแก้ไข รุ่น ' + version : 'ส่งงานวิจัย');
    save_('Submissions', job); return publicSubmission_(user, job);
  } catch (error) { file.setTrashed(true); throw error; }
}
function download_(user, data) {
  var job = job_(data.id); demand_(canRead_(user, job), 'คุณไม่มีสิทธิ์เปิดไฟล์นี้');
  var version = job.versions.filter(function (v) { return v.version === Number(data.version); })[0]; demand_(version, 'ไม่พบไฟล์รุ่นนี้');
  var blob = DriveApp.getFileById(version.fileId).getBlob();
  return { name: version.name, base64: Utilities.base64Encode(blob.getBytes()), mime: 'application/pdf' };
}
function assign_(user, data) {
  var job = job_(data.id); unchanged_(job, data); var reviewer = find_('Users', data.reviewerId); demand_(reviewer && reviewer.role === 'reviewer', 'กรุณาเลือกบัญชีผู้ประเมิน');
  demand_(!job.published && !(job.review && job.review.final), 'เปิดแก้ไขผลประเมินก่อนเปลี่ยนผู้ประเมิน');
  job.reviewerId = reviewer.id; job.review = null; job.published = false; job.status = 'อยู่ระหว่างประเมิน';
  history_(job, 'มอบหมายผู้ประเมิน'); save_('Submissions', job); return publicSubmission_(user, job);
}
function review_(user, data) {
  var job = job_(data.id); demand_(user.role === 'reviewer' && job.reviewerId === user.id, 'คุณไม่ได้รับมอบหมายให้ประเมินงานนี้');
  demand_(data.version === job.version, 'มีฉบับงานใหม่ กรุณาโหลดรายการใหม่');
  demand_(!job.published && !(job.review && job.review.final), 'ส่งผลประเมินแล้ว กรุณาติดต่อผู้ดูแลเพื่อเปิดแก้ไข');
  var score = score_(data.answers); var final = data.final === true;
  var review = { id: Utilities.getUuid(), version: job.version, reviewerId: user.id, answers: data.answers, total: score.total, average: score.average, comment: cleanText_(data.comment, 5000), final: final, at: new Date().toISOString() };
  if (final) save_('Evaluations', { id: Utilities.getUuid(), submissionId: job.id, rubric: job.rubric, review: review });
  job.review = review; history_(job, final ? 'ผู้ประเมินส่งผลแล้ว รอผู้ดูแลเผยแพร่' : 'บันทึกร่างผลประเมิน');
  save_('Submissions', job); return publicSubmission_(user, job);
}
function publish_(user, data) {
  var job = job_(data.id); unchanged_(job, data); demand_(job.review && job.review.final && job.review.version === job.version, 'ต้องมีผลประเมินฉบับปัจจุบันที่ส่งแล้ว');
  demand_(data.status === 'ต้องแก้ไข' || data.status === 'ผ่านการประเมิน', 'กรุณาเลือกผลการพิจารณา');
  job.status = data.status; job.published = true;
  job.evaluationHistory = (job.evaluationHistory || []).filter(function (e) { return e.review.id !== job.review.id; });
  job.evaluationHistory.push({ version: job.version, rubric: job.rubric, review: job.review, publishedAt: new Date().toISOString(), status: data.status });
  history_(job, 'เผยแพร่ผล: ' + data.status); save_('Submissions', job); return publicSubmission_(user, job);
}

