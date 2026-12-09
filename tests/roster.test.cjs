const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
async function roster(){const p=path.join(__dirname,'../js/roster.js');assert.equal(fs.existsSync(p),true,'roster lookup module must exist');return import(pathToFileURL(p).href);}
test('public roster contains all 109 supplied records without duplicate names',async()=>{
  const {STAFF,normalizeName}=await roster();assert.equal(STAFF.length,109);assert.equal(new Set(STAFF.map(p=>normalizeName(p.name))).size,109);
  assert.deepEqual(STAFF.reduce((counts,p)=>(counts[p.position]=(counts[p.position]||0)+1,counts),{}),{academic_secondary:1,admin:1,hod:9,teacher:96,academic_primary:1,director:1});
});
test('lookup tolerates name spacing while preserving supplied position and subject',async()=>{
  const {findStaff}=await roster();const person=findStaff('  นางนันทกา บินตาฮี  ');assert.equal(person.name,'นางนันทกา  บินตาฮี');assert.equal(person.position,'academic_secondary');assert.equal(person.subject,'วิทยาศาสตร์');
  assert.equal(findStaff('mr.ceazar b.baizon').name,'Mr.Ceazar B.baizon');assert.equal(findStaff('ไม่มีชื่อในรายชื่อ'),null);
});
test('subject autofill maps source labels to accepted server subjects',async()=>{
  const {submissionSubject,findStaff}=await roster();assert.equal(submissionSubject({subject:'วิทยาศาสตร์'}),'วิทยาศาสตร์และเทคโนโลยี');assert.equal(submissionSubject({subject:'เทคโนโลยี'}),'วิทยาศาสตร์และเทคโนโลยี');assert.equal(submissionSubject({subject:'สังคมศึกษา ศาสนาและวัฒนธรรม'}),'สังคมศึกษา ศาสนา และวัฒนธรรม');assert.equal(submissionSubject(findStaff('ผู้ดูแลระบบ')),'');
});

