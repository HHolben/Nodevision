// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/FamilyTextEncoding.test.mjs
// Test exact UTF-8 formatting and safe rejection of nonrepresentable source bytes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectFamilyTextBytes, encodeFamilyText } from './FamilyTextEncoding.mjs';

test('UTF-8 BOM and uniform line endings survive an edit', () => {
  const format = inspectFamilyTextBytes(Uint8Array.from([239,187,191,65,13,10,66]));
  const encoded = encodeFamilyText('C\nD', format);
  assert.equal(encoded.content, 'C\r\nD'); assert.equal(encoded.bom, true);
  assert.deepEqual([...encoded.bytes], [239,187,191,67,13,10,68]);
  assert.deepEqual([...encodeFamilyText('A\nB', inspectFamilyTextBytes(Uint8Array.from([65,13,66]))).bytes], [65,13,66]);
});

test('invalid UTF-8, binary NUL and mixed line endings refuse text serialization', () => {
  for (const bytes of [[255,65], [65,0,66], [65,13,10,66,10,67]]) {
    const format = inspectFamilyTextBytes(Uint8Array.from(bytes));
    assert.ok(format.error); assert.throws(() => encodeFamilyText('changed', format), /encoding-aware editor/);
  }
  const declared = new TextEncoder().encode('<?xml version="1.0" encoding="ISO-8859-1"?><root/>');
  assert.throws(() => encodeFamilyText('changed', inspectFamilyTextBytes(declared)), /non-UTF-8 encoding/);
  assert.deepEqual([...encodeFamilyText('new', inspectFamilyTextBytes(null)).bytes], [110,101,119]);
});
