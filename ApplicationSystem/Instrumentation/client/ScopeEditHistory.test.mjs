// Nodevision/ApplicationSystem/Instrumentation/client/ScopeEditHistory.test.mjs
// These tests verify bounded scope-edit history and explicit omission accounting.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { priorScopeEdits } from './ScopeEditHistory.mjs';

test('known consecutive scope edits remain flat, ordered and bounded', () => {
  let previous;
  for (let i = 0; i < 10; i++) previous = { acquisitionId: String(i), ...priorScopeEdits(previous) };
  assert.deepEqual(previous.priorScopeEdits.map(edit => edit.acquisitionId), ['1', '2', '3', '4', '5', '6', '7', '8']);
  assert.equal(previous.priorScopeEditsOmitted, 1);
  assert.ok(previous.priorScopeEdits.every(edit => !('priorScopeEdits' in edit)));
  assert.match(previous.priorScopeEditsNote, /other edits may be missing/);
  assert.equal(Object.hasOwn(priorScopeEdits({ acquisitionId: 'x', wavSha256: 'source-hash' }).priorScopeEdits[0], 'wavSha256'), false);
});

test('malformed or overflowing prior history is rejected before creating another edit', () => {
  for (const previous of ['invalid', { priorScopeEdits: 42 }, { priorScopeEdits: [null] }, { priorScopeEdits: [{ priorScopeEdits: [] }] }, { priorScopeEdits: [{ wavSha256: 'unverified' }] }, { priorScopeEdits: Array(9).fill({}) }, { priorScopeEditsOmitted: -1 }, { priorScopeEditsOmitted: '1' }, { priorScopeEdits: Array(8).fill({}), priorScopeEditsOmitted: Number.MAX_SAFE_INTEGER }]) {
    assert.throws(() => priorScopeEdits(previous), /Invalid scope manifest history/);
  }
});
