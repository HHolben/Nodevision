import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMeshPrimitive } from './MeshPrimitives.mjs';

test('primitives have finite nondegenerate consistently wound triangles', () => {
  for (const type of ['vertex', 'plane', 'ellipse', 'cube', 'sphere', 'cylinder']) {
    const mesh = createMeshPrimitive(type);
    assert.equal(mesh.normals.length, mesh.faces.length);
    for (const [i, face] of mesh.faces.entries()) {
      assert.equal(new Set(face).size, 3, type);
      const normal = mesh.normals[i];
      assert.ok(normal.every(Number.isFinite), `${type} degenerate face ${i}`);
      assert.ok(Math.abs(Math.hypot(...normal) - 1) < 1e-9);
      if (['plane', 'ellipse'].includes(type)) assert.ok(normal[2] > .99, type);
      else if (type !== 'vertex') {
        const centroid = [0,1,2].map(axis => face.reduce((sum, v) => sum + mesh.vertices[v][axis], 0) / 3);
        assert.ok(normal.reduce((sum, n, axis) => sum + n * centroid[axis], 0) > 0, `${type} inward face ${i}`);
      }
    }
  }
});

test('solid topology is closed, welded and bounded', () => {
  for (const type of ['cube', 'sphere', 'cylinder']) {
    const mesh = createMeshPrimitive(type), edges = new Map();
    for (const face of mesh.faces) for (let i = 0; i < 3; i++) {
      const a = face[i], b = face[(i + 1) % 3], key = [a,b].sort((x,y) => x-y).join(':');
      const entry = edges.get(key) || { count: 0, direction: 0 };
      entry.count++; entry.direction += a < b ? 1 : -1; edges.set(key, entry);
    }
    for (const edge of edges.values()) assert.deepEqual(edge, { count: 2, direction: 0 }, type);
    assert.equal(new Set(mesh.vertices.map(v => v.map(n => n.toFixed(8)).join(','))).size, mesh.vertices.length, type);
  }
});

test('parameter validation and subdivision', () => {
  assert.equal(createMeshPrimitive('plane', { subdivisions: 3 }).faces.length, 18);
  assert.equal(createMeshPrimitive('ellipse', { segments: 5 }).faces.length, 5);
  assert.throws(() => createMeshPrimitive('sphere', { horizontalSegments: 100000 }));
  assert.throws(() => createMeshPrimitive('cube', { width: -1 }));
  assert.throws(() => createMeshPrimitive('unknown'));
});
