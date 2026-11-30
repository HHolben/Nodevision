// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldSerializationMath.mjs
// This module provides shared numeric normalization for serializing editable world geometry.

export function round3(n) {
  return Math.round(Number(n) * 1000) / 1000;
}
