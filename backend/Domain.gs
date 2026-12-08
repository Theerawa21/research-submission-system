var DEFAULT_RUBRIC_ = ['ชื่อเรื่อง', 'ความเป็นมา', 'วัตถุประสงค์', 'เอกสารที่เกี่ยวข้อง', 'วิธีวิจัย', 'เครื่องมือ', 'การวิเคราะห์ข้อมูล', 'ผลการวิจัย', 'การอภิปรายผล', 'การนำไปใช้'];
var SUBJECTS_ = ['ภาษาไทย', 'คณิตศาสตร์', 'วิทยาศาสตร์และเทคโนโลยี', 'สังคมศึกษา ศาสนา และวัฒนธรรม', 'สุขศึกษาและพลศึกษา', 'ศิลปะ', 'การงานอาชีพ', 'ภาษาต่างประเทศ', 'ปฐมวัย', 'กิจกรรมพัฒนาผู้เรียน', 'อื่น ๆ'];
var STATUSES_ = ['รับงานแล้ว', 'อยู่ระหว่างประเมิน', 'ต้องแก้ไข', 'ผ่านการประเมิน'];

function demand_(ok, message) { if (!ok) throw new Error(message); }
function cleanText_(value, max) { return typeof value === 'string' ? value.trim().slice(0, max) : ''; }
function username_(value) {
  var username = typeof value === 'string' ? value.trim().toLowerCase() : '';
  demand_(/^[a-z0-9ก-๙_.-]{3,50}$/.test(username), 'ชื่อผู้ใช้ต้องยาว 3–50 ตัว ใช้อักษรไทย/อังกฤษ ตัวเลข จุด ขีดล่าง หรือขีดกลาง'); return username;
}
function validateSubmission_(data) {
  demand_(data && cleanText_(data.name, 150) && cleanText_(data.title, 400), 'กรุณากรอกชื่อและชื่องานวิจัย');
  demand_(SUBJECTS_.indexOf(data.subject) >= 0, 'กรุณาเลือกกลุ่มสาระการเรียนรู้');
  demand_(data.consent === true, 'กรุณายืนยันสิทธิ์ในผลงาน');
  var file = data.file || {};
  demand_(/\.pdf$/i.test(file.name || '') && file.mime === 'application/pdf', 'รองรับไฟล์ PDF เท่านั้น');
  demand_(typeof file.base64 === 'string' && file.base64.length <= 13981016, 'ไฟล์ต้องมีขนาดไม่เกิน 10 MB');
  demand_(/^JVBERi[0-9A-Za-z+/]*={0,2}$/.test(file.base64) && file.base64.length % 4 === 0, 'เนื้อหาไฟล์ไม่ใช่ PDF ที่ถูกต้อง');
  return data;
}
function score_(answers) {
  demand_(Array.isArray(answers) && answers.length === 10 && answers.every(function (n) { return Number.isInteger(n) && n >= 1 && n <= 5; }), 'กรุณาให้คะแนนครบ 10 ข้อ ข้อละ 1–5');
  var total = answers.reduce(function (a, b) { return a + b; }, 0);
  return { total: total, average: total / 10 };
}
function canRead_(user, job) { return !!user && (user.role === 'admin' || job.ownerId === user.id || (user.role === 'reviewer' && job.reviewerId === user.id)); }
function publicUser_(user) { return { id: user.id, name: user.name, username: user.username, role: user.role }; }
function publicSubmission_(user, job) {
  var privileged = user.role === 'admin' || (user.role === 'reviewer' && job.reviewerId === user.id);
  var visible = privileged || (job.published && job.review && job.review.final && job.review.version === job.version);
  return { id: job.id, name: job.name, subject: job.subject, title: job.title, status: job.status,
    createdAt: job.createdAt, updatedAt: job.updatedAt, version: job.version, reviewerId: privileged ? job.reviewerId : null,
    published: !!job.published, rubric: job.rubric, review: visible ? (job.review || null) : null,
    evaluationHistory: (job.evaluationHistory || []).map(function (e) { return { version: e.version, rubric: e.rubric, review: e.review, publishedAt: e.publishedAt, status: e.status }; }),
    versions: (job.versions || []).map(function (v) { return { version: v.version, name: v.name, createdAt: v.createdAt }; }),
    history: (job.history || []).map(function (h) { return { at: h.at, text: h.text }; }) };
}

