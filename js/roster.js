import {STAFF} from '../data/staff.js?v=20261209-1';
export {STAFF};
export function normalizeName(name){return String(name??'').normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase();}
const byName=new Map(STAFF.map(person=>[normalizeName(person.name),person]));
export function findStaff(name){return byName.get(normalizeName(name))||null;}
export function submissionSubject(person){
  const subject=person?.subject||'';
  if(subject==='วิทยาศาสตร์'||subject==='เทคโนโลยี')return 'วิทยาศาสตร์และเทคโนโลยี';
  if(subject==='สังคมศึกษา ศาสนาและวัฒนธรรม')return 'สังคมศึกษา ศาสนา และวัฒนธรรม';
  return subject==='-'?'':subject;
}
export function positionLabel(position){return {academic_secondary:'ฝ่ายวิชาการมัธยมศึกษา',academic_primary:'ฝ่ายวิชาการประถมศึกษา',admin:'ผู้ดูแลระบบ',hod:'หัวหน้ากลุ่มสาระการเรียนรู้',teacher:'ครู',director:'ผู้อำนวยการ'}[position]||position;}

