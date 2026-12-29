import test from 'node:test';
import assert from 'node:assert/strict';
import { sliceObjEdgeSource } from './ObjSliceSource.mjs';

test('splitting an edge retains unrelated records and resolves negative vertex indices', () => {
  const source = '# keep\r\nmtllib m.mtl\r\no Hull\r\ng Main\r\nv 0 0 0\r\nv 2 0 0\r\nv 0 2 0\r\nvt 0 0\r\nvn 0 0 1\r\nusemtl Paint\r\ns 3\r\nf -3 -2 -1 # triangle\r\nl -2/1 -1/1\r\np -1\r\n# tail\r\n';
  const result = sliceObjEdgeSource(source, 0, 1, [1, 0, 0]);
  assert.equal(result.vertexIndex, 3);
  assert.equal(result.source, source.replace('v 0 2 0\r\n', 'v 0 2 0\r\nv 1 0 0\r\n').replace('f -3 -2 -1 # triangle', 'f 1 4 2 3 # triangle').replace('l -2/1 -1/1', 'l 2/1 3/1').replace('p -1', 'p 3'));
});

test('splits all appearances including the closing edge and leaves positive refs intact', () => {
  const source = 'v 0 0 0\nv 2 0 0\nv 0 2 0\nf 1 2 3 # face\nl 3 1\nf 2 3 1\n';
  const result = sliceObjEdgeSource(source, 0, 2, [0, 1, 0]);
  assert.equal(result.source, 'v 0 0 0\nv 2 0 0\nv 0 2 0\nv 0 1 0\nf 1 2 3 4 # face\nl 3 4 1\nf 2 3 4 1\n');
});

test('rejects unsupported edits before changing the source', () => {
  const textured = 'v 0 0 0\nv 1 0 0\nv 0 1 0\nvt 0 0\nf 1/1 2/1 3/1\n';
  assert.throws(() => sliceObjEdgeSource(textured, 0, 1, [0.5, 0, 0]), /Textured or normal-indexed/);
  const interleaved = 'v 0 0 0\nv 1 0 0\nl 1 2\nv 0 1 0\n';
  assert.throws(() => sliceObjEdgeSource(interleaved, 0, 1, [0.5, 0, 0]), /later vertex declaration/);
  assert.throws(() => sliceObjEdgeSource('v 0 0 0\nv 1 0 0\ncurv 0 1 1 2\nl 1 2\n', 0, 1, [0.5, 0, 0]), /free-form/);
  assert.throws(() => sliceObjEdgeSource('v 0 0 0\nv 1 0 0\nl -3 -1\n', 0, 1, [0.5, 0, 0]), /unsupported vertex reference/);
});
