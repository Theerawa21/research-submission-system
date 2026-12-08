const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
function ownerContext(active,effective){let installed=0,promoted=0;const ctx=vm.createContext({Session:{getActiveUser:()=>({getEmail:()=>active}),getEffectiveUser:()=>({getEmail:()=>effective})},setupNewSystem_:()=>installed++,promoteConfiguredAdmin_:()=>promoted++});const p=path.join(__dirname,'../backend/Admin.gs');if(fs.existsSync(p))vm.runInContext(fs.readFileSync(p,'utf8'),ctx);return{ctx,counts:()=>({installed,promoted})};}
test('installation commands are callable by the signed-in project owner',()=>{const s=ownerContext('owner@example.com','owner@example.com');assert.equal(typeof s.ctx.installSystem,'function');s.ctx.installSystem();s.ctx.promoteAdministrator();assert.deepEqual(s.counts(),{installed:1,promoted:1});});
test('anonymous web app callers cannot initialize or promote administrators',()=>{for(const [active,effective] of [['','owner@example.com'],['attacker@example.com','owner@example.com'],['','']]){const s=ownerContext(active,effective);assert.equal(typeof s.ctx.installSystem,'function');assert.throws(()=>s.ctx.installSystem());assert.throws(()=>s.ctx.promoteAdministrator());assert.deepEqual(s.counts(),{installed:0,promoted:0});}});

