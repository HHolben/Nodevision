// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldMeshMaterial.mjs
// This module constructs the standard and liquid materials used for Game View meshes.

export function createWorldMeshMaterial(THREE, materialOpts = null, fallbackColor = "#888") {
  const opts = materialOpts || { color: fallbackColor };
  if (opts.isLiquid === true) {
    return new THREE.MeshBasicMaterial({
      color: opts.color || fallbackColor || "#2f83b7",
      transparent: true,
      opacity: Number.isFinite(opts.opacity) ? opts.opacity : 0.48,
      depthWrite: false,
      side: opts.side || THREE.DoubleSide,
      toneMapped: false
    });
  }
  return new THREE.MeshStandardMaterial(opts);
}


