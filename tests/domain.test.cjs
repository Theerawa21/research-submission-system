const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const sourcePath = path.join(__dirname, '../backend/Domain.gs');
const ctx = vm.createContext({});
if (fs.existsSync(sourcePath)) vm.runInContext(fs.readFileSync(sourcePath, 'utf8'), ctx);

test('validates required submission fields and PDF signature', () => {
  assert.equal(typeof ctx.validateSubmission_, 'function');
  const valid = { name: 'ครูทดสอบ', subject: 'ภาษาไทย', title: 'วิจัยการอ่าน', consent: true, file: { name: 'งาน.pdf', mime: 'application/pdf', base64: 'JVBERi0xLjQK' } };
  assert.doesNotThrow(() => ctx.validateSubmission_(valid));
  assert.throws(() => ctx.validateSubmission_({ ...valid, title: '' }));
  assert.throws(() => ctx.validateSubmission_({ ...valid, consent: false }));
  assert.throws(() => ctx.validateSubmission_({ ...valid, file: { ...valid.file, base64: 'aGVsbG8=' } }));
  assert.throws(() => ctx.validateSubmission_({ ...valid, file: { ...valid.file, base64: 'JVBER' + 'A'.repeat(14 * 1024 * 1024) } }));
});
test('scores ten integer answers without inventing a pass threshold', () => {
  assert.equal(typeof ctx.score_, 'function');
  const score = ctx.score_(Array(10).fill(4));
  assert.equal(score.total, 40); assert.equal(score.average, 4);
  assert.throws(() => ctx.score_(Array(9).fill(4)));
  assert.throws(() => ctx.score_([0, ...Array(9).fill(4)]));
  assert.throws(() => ctx.score_([1.5, ...Array(9).fill(4)]));
});
test('owner, assigned reviewer and admin can read; other users cannot', () => {
  assert.equal(typeof ctx.canRead_, 'function');
  const job = { ownerId: 'a', reviewerId: 'r' };
  assert.equal(ctx.canRead_({ id: 'a', role: 'author' }, job), true);
  assert.equal(ctx.canRead_({ id: 'r', role: 'reviewer' }, job), true);
  assert.equal(ctx.canRead_({ id: 'x', role: 'admin' }, job), true);
  assert.equal(ctx.canRead_({ id: 'x', role: 'author' }, job), false);
});
test('author views hide private IDs and unpublished evaluations', () => {
  assert.equal(typeof ctx.publicSubmission_, 'function');
  const job = { id: 's', ownerId: 'a', reviewerId: 'r', version: 2, review: { version: 2, answers: Array(10).fill(5), comment: 'private', final: true }, published: false, versions: [{ version: 1, fileId: 'secret1' }, { version: 2, fileId: 'secret2' }] };
  const hidden = ctx.publicSubmission_({ id: 'a', role: 'author' }, job);
  assert.equal(hidden.review, null); assert.equal(JSON.stringify(hidden).includes('secret'), false);
  assert.equal(ctx.publicSubmission_({ id: 'a', role: 'author' }, { ...job, published: true }).review.comment, 'private');
  assert.equal(ctx.publicSubmission_({ id: 'a', role: 'author' }, { ...job, published: true, review: { ...job.review, version: 1 } }).review, null);
  assert.equal(ctx.publicSubmission_({ id: 'a', role: 'reviewer' }, job).review, null, 'promoting the owner to reviewer must not reveal unpublished feedback on their own paper');
});
