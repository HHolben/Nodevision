// Nodevision/scripts/r1/standardsReviews.test.mjs
// Verify manual standards evidence expires when source bytes or required review findings change.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { reviewIsCurrent } from './standardsReviews.mjs';

test('manual review is accepted only for the reviewed bytes and complete evidence', () => {
  const source = Buffer.from('reviewed source\n');
  const findings = Object.fromEntries(['architecture','security','errors','cleanup','licensing','privacy','readability','documentation','modularity'].map(key => [key, 'Reviewed with limitations.']));
  const entry = { outcome:'reviewed', reviewer:'test reviewer', date:'2026-12-05', findings, sha256:createHash('sha256').update(source).digest('hex') };
  assert.equal(reviewIsCurrent(source, entry), true);
  assert.equal(reviewIsCurrent(Buffer.from('changed source\n'), entry), false);
  assert.equal(reviewIsCurrent(source, { ...entry, findings:{ ...findings, security:'' } }), false);
  assert.equal(reviewIsCurrent(source, undefined), false);
  assert.equal(reviewIsCurrent(source, { ...entry, outcome:'pending' }), false);
});
