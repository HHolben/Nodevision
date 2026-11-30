// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldSaveObservation.mjs
// This module compares serialized world save snapshots around an asynchronous write. It ignores the serializer's generated save timestamp while retaining the document's other persisted properties.

export function worldSaveObservation(definition) {
  if (!definition || typeof definition !== 'object') throw new Error('World save snapshot is unavailable.');
  const metadata = { ...definition.metadata };
  delete metadata.lastSavedAt;
  return JSON.stringify({ ...definition, metadata });
}
