// Nodevision/ApplicationSystem/public/PointCloud/PlaneSurface.mjs
// This module displays a fitted source-coordinate rectangle in the local point frame and exports its non-destructive derived surface as OBJ text.

export function planeObj(plane, sourceName = '', sourceIndices = null) {
  const source = String(sourceName).replace(/[\r\n]/g, ' ');
  const identities = [];
  if (sourceIndices) for (let i = 0; i < sourceIndices.length; i += 100) identities.push(`# Source indices (zero-based): ${Array.from(sourceIndices.subarray(i, i + 100)).join(' ')}`);
  return ['# Nodevision fitted plane from sampled points', `# Source: ${source}`, '# Coordinates use source XYZ units; CRS is not inferred.',
    `# Sample count: ${plane.count}; RMS residual: ${plane.rms}`, `# Plane origin: ${plane.origin.join(' ')}; normal: ${plane.normal.join(' ')}`, ...identities, ...plane.corners.map(point => `v ${point.join(' ')}`), 'f 1 2 3 4', ''].join('\n');
}

export function showPlaneSurface(scene, THREE, plane, origin) {
  const positions = new Float32Array(plane.corners.flatMap(point => [point[0] - origin[0], point[2] - origin[2], origin[1] - point[1]]));
  if (positions.some(value => !Number.isFinite(value))) throw Error('Plane extent exceeds rendering limits.');
  const geometry = new THREE.BufferGeometry();
  let material;
  try {
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    material = new THREE.MeshBasicMaterial({color: 0x41a7ff, transparent: true, opacity: .4, side: THREE.DoubleSide, depthWrite: false});
    const mesh = new THREE.Mesh(geometry, material);
    scene.add(mesh);
    return () => { scene.remove(mesh); geometry.dispose(); material.dispose(); };
  } catch (error) {
    geometry.dispose(); material?.dispose(); throw error;
  }
}
