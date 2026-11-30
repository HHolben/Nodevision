// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldStlSerialization.mjs
// This module serializes the editable Game View triangle vertices to the existing ASCII STL document format.

export function buildAsciiStl(vertices = []) {
  const pts = Array.isArray(vertices) ? vertices : [];
  const safePts = pts.length >= 3 ? pts : [
    { x: 0, y: 0, z: 0 },
    { x: 0.5, y: 0, z: 0 },
    { x: 0, y: 0, z: 0.5 }
  ];
  const lines = ["solid edited"];
  for (let i = 0; i < safePts.length; i += 3) {
    const a = safePts[i];
    const b = safePts[(i + 1) % safePts.length];
    const c = safePts[(i + 2) % safePts.length];
    const ax = a.x || 0, ay = a.y || 0, az = a.z || 0;
    const bx = b.x || 0, by = b.y || 0, bz = b.z || 0;
    const cx = c.x || 0, cy = c.y || 0, cz = c.z || 0;
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = (uy * vz) - (uz * vy);
    const ny = (uz * vx) - (ux * vz);
    const nz = (ux * vy) - (uy * vx);
    lines.push(`  facet normal ${nx} ${ny} ${nz}`);
    lines.push("    outer loop");
    lines.push(`      vertex ${ax} ${ay} ${az}`);
    lines.push(`      vertex ${bx} ${by} ${bz}`);
    lines.push(`      vertex ${cx} ${cy} ${cz}`);
    lines.push("    endloop");
    lines.push("  endfacet");
  }
  lines.push("endsolid edited");
  return lines.join("\n");
}
