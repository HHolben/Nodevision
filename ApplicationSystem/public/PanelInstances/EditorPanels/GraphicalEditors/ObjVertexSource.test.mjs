import test from 'node:test';
import assert from 'node:assert/strict';
import { updateObjVertexCoordinates } from './ObjVertexSource.mjs';

test('editing a vertex preserves all unrelated source and its trailing fields', () => {
  const source = '# precision stays\r\nmtllib model.mtl\r\nv 1.1234567890123 0 0 # first\r\n  v\t1.0  2e0\t3  0.5 0.7 0.9 # color\r\nvt 0 0\r\nvn 0 0 1\r\nusemtl metal\r\ns 2\r\nf -2/1/1 -1/1/1 -2/1/1\r\n';
  const actual = updateObjVertexCoordinates(source, new Map([[1, [1.234567890123, -4, 3]]]));
  assert.equal(actual, source.replace('1.0  2e0\t3  0.5', '1.234567890123  -4\t3  0.5'));
});

test('ignores invalid vertex records just as the editor parser does', () => {
  const source = 'v 1 2 # incomplete\nv 1 2 3\nv NaN 0 0\nv 4 5 6\n';
  assert.equal(updateObjVertexCoordinates(source, new Map([[1, [7, 8, 9]]])), source.replace('v 4 5 6', 'v 7 8 9'));
});

test('unchanged vertices stay byte-for-byte and invalid updates fail', () => {
  const source = 'v 1.000 2e0 3.000 # unchanged\n';
  assert.equal(updateObjVertexCoordinates(source, new Map([[0, [1, 2, 3]]])), source);
  assert.throws(() => updateObjVertexCoordinates(source, new Map([[1, [0, 0, 0]]])), /no longer exists/);
  assert.throws(() => updateObjVertexCoordinates(source, new Map([[0, [NaN, 0, 0]]])), /Invalid/);
});
