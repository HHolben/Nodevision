import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendGlbPrimitives, readGlbDocument } from './GLBAppendPrimitives.mjs';
import { createMeshPrimitive } from './MeshPrimitives.mjs';

function fixture(json, bin = new Uint8Array()) {
  const text = new TextEncoder().encode(JSON.stringify(json)), jsonLength = (text.length + 3) & ~3, binLength = (bin.length + 3) & ~3;
  const bytes = new Uint8Array(20 + jsonLength + (binLength ? 8 + binLength : 0)), view = new DataView(bytes.buffer);
  view.setUint32(0, 0x46546c67, true); view.setUint32(4, 2, true); view.setUint32(8, bytes.length, true);
  view.setUint32(12, jsonLength, true); view.setUint32(16, 0x4e4f534a, true); bytes.fill(32, 20, 20 + jsonLength); bytes.set(text, 20);
  if (binLength) { view.setUint32(20 + jsonLength, binLength, true); view.setUint32(24 + jsonLength, 0x004e4942, true); bytes.set(bin, 28 + jsonLength); }
  return bytes;
}

test('append retains original scene records and binary resources, and writes point and triangle modes', () => {
  const json = { asset: { version: '2.0', extras: { author: 'test' } }, extensionsUsed: ['EXAMPLE_ext'], extensions: { EXAMPLE_ext: { data: [1,2] } }, scene: 0, scenes: [{ name: 'Original', nodes: [0], extras: { keep: true } }], nodes: [{ name: 'Rig', mesh: 0, skin: 0, children: [1] }, { name: 'Joint', translation: [1,2,3] }], meshes: [{ name: 'Original mesh', weights: [.5], primitives: [{ attributes: { POSITION: 0 }, targets: [{ POSITION: 0 }], material: 0 }] }], materials: [{ name: 'Textured', pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }], textures: [{ source: 0 }], images: [{ bufferView: 0, mimeType: 'image/png' }], cameras: [{ type: 'perspective', perspective: { yfov: 1, znear: .1 } }], skins: [{ joints: [1] }], animations: [{ name: 'Animation', samplers: [], channels: [] }], buffers: [{ byteLength: 12 }], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 12 }], accessors: [{ bufferView: 0, componentType: 5126, count: 1, type: 'VEC3', min: [0,0,0], max: [0,0,0] }] };
  const bin = Uint8Array.from({ length: 12 }, (_, i) => i + 1), original = fixture(json, bin);
  const output = appendGlbPrimitives(original, [
    { name: 'Point', mode: 0, positions: [2,3,4], translation: [5,6,7] },
    { name: 'Triangle', positions: [0,0,0,1,0,0,0,1,0], indices: [0,1,2], normals: [0,0,1,0,0,1,0,0,1] },
  ]);
  const { json: result, binary } = readGlbDocument(output);
  for (const key of ['asset','extensionsUsed','extensions','materials','textures','images','cameras','skins','animations']) assert.deepEqual(result[key], json[key], key);
  for (const key of ['nodes','meshes','bufferViews','accessors']) assert.deepEqual(result[key].slice(0, json[key].length), json[key], key);
  assert.deepEqual(result.scenes[0].nodes, [0,2,3]);
  assert.deepEqual(binary.slice(0, bin.length), bin);
  assert.equal(result.meshes[1].primitives[0].mode, 0);
  assert.equal(result.meshes[2].primitives[0].mode, 4);
  assert.deepEqual(result.nodes[2].translation, [5,6,7]);
  assert.deepEqual(readGlbDocument(original).json, json);
});

test('rejects malformed GLBs, external buffers and loose triangle vertices', () => {
  assert.throws(() => readGlbDocument(new Uint8Array(20)));
  assert.throws(() => appendGlbPrimitives(fixture({ asset:{version:'2.0'}, scenes:[{}], buffers:[{ uri:'other.bin',byteLength:4 }] }), []), /external buffers/);
  assert.throws(() => appendGlbPrimitives(fixture({ asset:{version:'2.0'}, scenes:[{}] }), [{ positions:[0,0,0, 1,0,0, 0,1,0, 2,2,2], indices:[0,1,2] }]), /loose vertices/);
});

test('independently appends every generated primitive with its topology and transform', () => {
  const baseline = fixture({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [] }] });
  for (const type of ['vertex', 'plane', 'ellipse', 'cube', 'sphere', 'cylinder']) {
    const mesh = createMeshPrimitive(type);
    const primitive = { name: type, mode: type === 'vertex' ? 0 : 4, positions: mesh.vertices.flat(), indices: mesh.faces.flat(), translation: [3, 4, 5], scale: [2, 3, 4] };
    const output = appendGlbPrimitives(baseline, [primitive]);
    const { json, binary } = readGlbDocument(output);
    const node = json.nodes[0], gltfMesh = json.meshes[node.mesh].primitives[0];
    assert.deepEqual(node.translation, [3, 4, 5], type);
    assert.deepEqual(node.scale, [2, 3, 4], type);
    assert.equal(gltfMesh.mode, type === 'vertex' ? 0 : 4, type);
    const positions = json.accessors[gltfMesh.attributes.POSITION];
    assert.equal(positions.count, mesh.vertices.length, type);
    const view = json.bufferViews[positions.bufferView];
    const data = new DataView(binary.buffer, binary.byteOffset + (view.byteOffset || 0) + (positions.byteOffset || 0), positions.count * 12);
    mesh.vertices.flat().forEach((value, i) => assert.ok(Math.abs(data.getFloat32(i * 4, true) - value) < 1e-6, `${type} coordinate ${i}`));
    if (type !== 'vertex') assert.equal(json.accessors[gltfMesh.indices].count, mesh.faces.length * 3, type);
  }
});

test('rebuilding from the same baseline reflects editing and deletion without duplicates', () => {
  const baseline = fixture({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [] }] });
  const cube = createMeshPrimitive('cube');
  const primitive = { positions: cube.vertices.flat(), indices: cube.faces.flat(), translation: [0, 0, 0] };
  const first = readGlbDocument(appendGlbPrimitives(baseline, [primitive])).json;
  const edited = readGlbDocument(appendGlbPrimitives(baseline, [{ ...primitive, translation: [2, 0, 0] }])).json;
  const removed = readGlbDocument(appendGlbPrimitives(baseline, [])).json;
  assert.equal(first.nodes.length, 1);
  assert.equal(edited.nodes.length, 1);
  assert.deepEqual(edited.nodes[0].translation, [2, 0, 0]);
  assert.equal(removed.nodes?.length || 0, 0);
});
