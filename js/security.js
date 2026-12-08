export function randomSalt() { return [...crypto.getRandomValues(new Uint8Array(16))].map(n=>n.toString(16).padStart(2,'0')).join(''); }
export async function deriveCredential(password, salt) {
  if (typeof password !== 'string' || !/^[a-f0-9]{32}$/.test(salt)) throw new Error('ข้อมูลรหัสผ่านไม่ถูกต้อง');
  const material = await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
  const bytes = Uint8Array.from(salt.match(/../g),x=>parseInt(x,16));
  const result=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:bytes},material,256);
  return [...new Uint8Array(result)].map(n=>n.toString(16).padStart(2,'0')).join('');
}
export function isServiceMessage(event,bound) {
  return !!bound.source && event.source === bound.source && event.origin === bound.origin && event.data?.channel === bound.channel;
}
export function isGoogleServiceOrigin(origin) { return /^https:\/\/(?:[a-z0-9-]+\.)?script\.googleusercontent\.com$/.test(origin) || /^https:\/\/[a-z0-9-]+-script\.googleusercontent\.com$/.test(origin) || origin === 'https://script.google.com'; }
export async function validatePdf(file) {
  if (!file || !/\.pdf$/i.test(file.name) || (file.type && file.type !== 'application/pdf')) throw new Error('กรุณาเลือกไฟล์ PDF เท่านั้น');
  if (file.size > 10485760) throw new Error('ไฟล์ต้องมีขนาดไม่เกิน 10 MB');
  const signature=new TextDecoder().decode(await file.slice(0,5).arrayBuffer());
  if (signature !== '%PDF-') throw new Error('เนื้อหาไฟล์ไม่ใช่ PDF กรุณาตรวจสอบไฟล์');
}
export async function encodePdf(file) {
  await validatePdf(file);
  const bytes=new Uint8Array(await file.arrayBuffer()); let binary='';
  for(let i=0;i<bytes.length;i+=32768) binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
  return { name:file.name, mime:'application/pdf', base64:btoa(binary) };
}
