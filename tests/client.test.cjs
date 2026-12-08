const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {pathToFileURL} = require('node:url');
const crypto = require('node:crypto');
async function client() { const p=path.join(__dirname,'../js/security.js'); assert.equal(fs.existsSync(p),true,'security module must exist'); return import(pathToFileURL(p).href); }
test('client password derivation matches independent PBKDF2 vector',async()=>{
  const {deriveCredential}=await client(); const salt='00112233445566778899aabbccddeeff';
  const verifier=await deriveCredential('LongPassword123!',salt);
  assert.equal(verifier,crypto.pbkdf2Sync('LongPassword123!',Buffer.from(salt,'hex'),600000,32,'sha256').toString('hex'));
});
test('message filter rejects wrong channel, source and lookalike origins',async()=>{
  const {isServiceMessage}=await client(); const source={}; const bound={source,origin:'https://x-script.googleusercontent.com',channel:'nonce'};
  const good={source,origin:bound.origin,data:{channel:'nonce',kind:'response',id:'id'}};
  assert.equal(isServiceMessage(good,bound),true);
  for (const patch of [{source:{}},{origin:'https://x-script.googleusercontent.com.attacker.test'},{data:{channel:'wrong',kind:'response'}}]) assert.equal(isServiceMessage({...good,...patch},bound),false);
});
test('file validation rejects oversized PDF, disguised file and malformed magic bytes',async()=>{
  const {validatePdf}=await client();
  const good=new File(['%PDF-1.4\ntest'],'test.pdf',{type:'application/pdf'});
  await assert.doesNotReject(()=>validatePdf(good));
  await assert.rejects(()=>validatePdf(new File(['html'],'test.pdf',{type:'application/pdf'})));
  await assert.rejects(()=>validatePdf(new File(['%PDF-1.4'],'test.html',{type:'text/html'})));
  await assert.rejects(()=>validatePdf(new File([new Uint8Array(10485761)],'big.pdf',{type:'application/pdf'})));
});
