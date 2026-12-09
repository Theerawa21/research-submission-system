const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

function service() {
  const tables = new Map(); const props = new Map([['SPREADSHEET_ID', 'separate-sheet'], ['ROOT_FOLDER_ID', 'separate-folder'], ['PEPPER', 'server-private-pepper'], ['APP_ORIGIN', 'https://theerawa21.github.io']]);
  const cache = new Map(); const files = new Map();
  props.set('STAFF_LOGIN_SALT','00112233445566778899aabbccddeeff');
  props.set('STAFF_LOGIN_VERIFIER',crypto.pbkdf2Sync('123456',Buffer.from(props.get('STAFF_LOGIN_SALT'),'hex'),600000,32,'sha256').toString('hex'));
  const context = {
    console, Date, JSON, Math, Number, String, Object, Array, RegExp, Error,
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props.get(k) || null, setProperty: (k,v) => props.set(k,v), setProperties: obj => Object.entries(obj).forEach(([k,v]) => props.set(k,v)) }) },
    CacheService: { getScriptCache: () => ({ get: k => cache.get(k) || null, put: (k,v) => cache.set(k,v), remove: k => cache.delete(k) }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { getUuid: () => crypto.randomUUID(), Charset: { UTF_8: 'utf8' }, DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (_,text) => [...crypto.createHash('sha256').update(text).digest()].map(n => n > 127 ? n-256 : n),
      computeHmacSha256Signature: (text,key) => [...crypto.createHmac('sha256',key).update(text).digest()].map(n => n > 127 ? n-256 : n),
      base64Decode: b64 => [...Buffer.from(b64,'base64')].map(n => n>127?n-256:n), base64Encode: bytes => Buffer.from(bytes.map(n=>(n+256)%256)).toString('base64'),
      newBlob: (bytes,mime,name) => ({ getBytes: () => bytes, getContentType: () => mime, getName: () => name }) },
    DriveApp: { getFolderById: () => ({ createFile(blob) { const id=crypto.randomUUID(); files.set(id,blob); return { getId: () => id, setTrashed: () => files.delete(id) }; } }), getFileById: id => ({ getBlob: () => files.get(id) }) },
    SpreadsheetApp: { openById: () => ({ getSheetByName(name) { if (!tables.has(name)) tables.set(name,[['id','data']]); const rows=tables.get(name); return { getDataRange: () => ({ getValues: () => rows.map(r=>[...r]) }), appendRow: row=>rows.push(row), getRange: (r,c,n,m) => ({ setValues: values => { values.forEach((row,i) => { rows[r-1+i] ||= []; row.forEach((v,j)=>rows[r-1+i][c-1+j]=v); }); }, getValues: () => rows.slice(r-1,r-1+n).map(row=>row.slice(c-1,c-1+m)) }), getLastRow: () => rows.length }; } }) }
  };
  vm.createContext(context);
  for (const file of ['Domain.gs','Staff.gs','Code.gs']) { const p=path.join(__dirname,'../backend',file); if(fs.existsSync(p)) vm.runInContext(fs.readFileSync(p,'utf8'),context); }
  return { c: context, props, tables, files };
}
const credential = n => ({ salt: 'a'.repeat(32), verifier: n.repeat(64) });
function register(s,username,role) {
  const r=s.c.api({action:'register',data:{name:username,username,...credential('a'),role}});
  assert.equal(r.ok,true,r.error); return r.data;
}
function call(s,auth,action,data={}) { return s.c.api({action,token:auth.token,data}); }
function versioned(s,auth,action,data={}) { const job=call(s,auth,'list').data.find(j=>j.id===data.id); return call(s,auth,action,{...data,expectedVersion:job.version,expectedReviewId:job.review?.id||null}); }
function promote(s,user,role) { const row=s.tables.get('Users').find(r=>r[0]===user.user.id); const data=JSON.parse(row[1]); data.role=role; row[1]=JSON.stringify(data); }
const submission = requestId => ({ requestId, name:'ครูทดสอบ',title:'วิจัยการอ่าน',subject:'ภาษาไทย',consent:true,file:{name:'test.pdf',mime:'application/pdf',base64:Buffer.from('%PDF-1.4\ntest').toString('base64')} });

test('public signup cannot self-assign admin role; session contains no credential',()=>{
  const s=service(); assert.equal(typeof s.c.api,'function'); const u=register(s,'author','admin');
  assert.equal(u.user.role,'author'); assert.equal('verifier' in u.user,false); assert.equal('credentialHash' in u.user,false);
  assert.equal(call(s,u,'users').ok,false);
});
test('login rejects invalid verifier and valid login creates a session',()=>{
  const s=service(); assert.equal(typeof s.c.api,'function'); register(s,'author');
  assert.equal(s.c.api({action:'login',data:{username:'author',verifier:'b'.repeat(64)}}).ok,false);
  const good=s.c.api({action:'login',data:{username:'author',verifier:'a'.repeat(64)}}); assert.equal(good.ok,true,good.error);
  assert.equal(call(s,{token:'unknown'},'list').ok,false);
  assert.equal(call(s,good.data,'logout').ok,true); assert.equal(call(s,good.data,'list').ok,false);
});
test('duplicate submissions return same reference and other accounts cannot read PDFs',()=>{
  const s=service(); assert.equal(typeof s.c.api,'function'); const a=register(s,'author_a'), b=register(s,'author_b');
  const first=call(s,a,'submit',submission('request-001')); assert.equal(first.ok,true,first.error);
  const retry=call(s,a,'submit',submission('request-001')); assert.equal(retry.data.id,first.data.id); assert.equal(s.files.size,1);
  assert.equal(call(s,b,'list').data.length,0);
  assert.equal(call(s,b,'download',{id:first.data.id,version:1}).ok,false);
  assert.equal(call(s,a,'download',{id:first.data.id,version:1}).data.base64,submission('x').file.base64);
  const other=call(s,b,'submit',submission('request-001')); assert.notEqual(other.data.id,first.data.id);
});
test('draft, assignment, publication and revision enforce role and version boundaries',()=>{
  const s=service(); assert.equal(typeof s.c.api,'function'); const a=register(s,'author_a'), admin=register(s,'admin'), reviewer=register(s,'reviewer_r'), outsider=register(s,'outsider_x');
  promote(s,admin,'admin'); promote(s,reviewer,'reviewer');
  const id=call(s,a,'submit',submission('request-002')).data.id;
  assert.equal(call(s,outsider,'review',{id,answers:Array(10).fill(5),final:true}).ok,false);
  assert.equal(versioned(s,admin,'assign',{id,reviewerId:reviewer.user.id}).ok,true);
  assert.equal(call(s,reviewer,'review',{id,version:1,answers:Array(10).fill(4),comment:'ปรับปรุง',final:false}).ok,true);
  assert.equal(call(s,a,'list').data[0].review,null);
  assert.equal(call(s,admin,'publish',{id,status:'ต้องแก้ไข'}).ok,false);
  assert.equal(call(s,reviewer,'review',{id,version:1,answers:Array(10).fill(4),comment:'ปรับปรุง',final:true}).ok,true);
  assert.equal(versioned(s,admin,'publish',{id,status:'ต้องแก้ไข'}).ok,true);
  assert.equal(call(s,a,'list').data[0].review.comment,'ปรับปรุง');
  assert.equal(call(s,reviewer,'review',{id,version:1,answers:Array(10).fill(5),final:true}).ok,false);
  const revised=call(s,a,'revise',{...submission('request-003'),id,expectedVersion:1}); assert.equal(revised.ok,true,revised.error);
  const job=call(s,a,'list').data[0]; assert.equal(job.version,2); assert.equal(job.versions.length,2); assert.equal(job.review,null);
  assert.equal(job.evaluationHistory.length,1); assert.equal(job.evaluationHistory[0].review.comment,'ปรับปรุง');
  assert.equal(call(s,admin,'publish',{id,status:'ผ่านการประเมิน'}).ok,false);
  assert.equal(call(s,a,'revise',{...submission('request-003'),id,expectedVersion:1}).ok,true);
  assert.equal(s.files.size,2);
});
test('stale admin publication and reopen reject a newer unseen review',()=>{
  const s=service(); const a=register(s,'author_a'), admin=register(s,'admin'), r=register(s,'reviewer_r'); promote(s,admin,'admin');promote(s,r,'reviewer');
  const id=call(s,a,'submit',submission('stale-001')).data.id;
  versioned(s,admin,'assign',{id,reviewerId:r.user.id});
  call(s,r,'review',{id,version:1,answers:Array(10).fill(4),final:true});
  const stale=call(s,admin,'list').data[0];
  versioned(s,admin,'reopen',{id});
  call(s,r,'review',{id,version:1,answers:Array(10).fill(5),final:true});
  assert.equal(call(s,admin,'publish',{id,status:'ผ่านการประเมิน',expectedVersion:stale.version,expectedReviewId:stale.review.id}).ok,false);
  assert.equal(call(s,admin,'reopen',{id,expectedVersion:stale.version,expectedReviewId:stale.review.id}).ok,false);
  assert.equal(versioned(s,admin,'publish',{id,status:'ผ่านการประเมิน'}).ok,true);
});
test('invalid files and expired sessions are rejected before writes',()=>{
  const s=service(); assert.equal(typeof s.c.api,'function'); const a=register(s,'author_a');
  assert.equal(call(s,a,'submit',{...submission('bad'),consent:false}).ok,false); assert.equal(s.files.size,0);
  const rows=s.tables.get('Sessions'); const data=JSON.parse(rows[1][1]); data.expiresAt=0; rows[1][1]=JSON.stringify(data);
  assert.equal(call(s,a,'list').ok,false);
});
test('registration uses a username without email and normalizes duplicate usernames',()=>{
  const s=service(); const author=register(s,'Research_Teacher');
  assert.equal(author.user.username,'research_teacher');
  assert.equal('email' in author.user,false);
  assert.equal(s.c.api({action:'register',data:{name:'Other',username:'RESEARCH_TEACHER',...credential('b')}}).ok,false);
  assert.equal(s.c.api({action:'register',data:{name:'Other',username:'teacher@example.com',...credential('b')}}).ok,false);
  assert.equal(s.c.api({action:'login',data:{username:'RESEARCH_TEACHER',verifier:'a'.repeat(64)}}).ok,true);
});
test('listed staff can log in with the requested common password, without self-granting admin',()=>{
  const s=service(); const username='staff-002';
  const saltResult=s.c.api({action:'salt',data:{username}});assert.equal(saltResult.ok,true);
  const verifier=crypto.pbkdf2Sync('123456',Buffer.from(saltResult.data.salt,'hex'),600000,32,'sha256').toString('hex');
  assert.equal(s.c.api({action:'login',data:{username,verifier:'0'.repeat(64)}}).ok,false);
  const result=s.c.api({action:'login',data:{username,verifier}});assert.equal(result.ok,true,result.error);
  assert.equal(result.data.user.name,'ผู้ดูแลระบบ');assert.equal(result.data.user.role,'author');
  const again=s.c.api({action:'login',data:{username,verifier}});assert.equal(again.data.user.id,result.data.user.id);
});
test('public registration cannot claim a reserved staff identity',()=>{
  const s=service();assert.equal(s.c.api({action:'register',data:{name:'Impersonator',username:'staff-001',...credential('b')}}).ok,false);
});

