// Nodevision/scripts/inst021-p2/mutate-result.test.mjs
// Test corrupt and incomplete transfer fixtures without altering application transport.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mutateReleasedChunk } from './mutate-result.mjs';
test('negative result mutations target exactly one real chunk', () => {
  const original = { offset: 0, channels: [[.25, .5], [-.25, -.5]] }, bytes = Buffer.from(JSON.stringify(original));
  const corrupted = JSON.parse(mutateReleasedChunk(bytes, 'corrupted-result'));
  assert.notEqual(corrupted.channels[0][0], original.channels[0][0]); assert.deepEqual(corrupted.channels[1], original.channels[1]);
  const partial = JSON.parse(mutateReleasedChunk(bytes, 'partial-result'));
  assert.equal(partial.channels[0].length, 1); assert.deepEqual(partial.channels[1], original.channels[1]);
  assert.throws(() => mutateReleasedChunk(Buffer.from('{"channels":[]}'), 'corrupted-result'));
  assert.throws(() => mutateReleasedChunk(bytes, 'unrecognized'));
});
