// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldDocumentSession.mjs
// This module associates an editable world instance with its mutation generation and serializes its save operations. It keeps operation ownership separate from persisted world data and does not treat runtime animation as an edit.

const owners = new WeakMap();

// A generation records observed mutations, not an equivalence test for undo history.
export function createWorldDocumentSession(path, isOwnerDisposed = () => false) {
  let generation = 0;
  let savedGeneration = 0;
  let activeSave = null;
  let disposed = false;
  const inactive = () => disposed || isOwnerDisposed();
  return {
    path,
    get generation() { return generation; },
    get dirty() { return generation !== savedGeneration; },
    get disposed() { return inactive(); },
    changed() { if (!inactive()) generation += 1; },
    beginSave() {
      if (inactive() || activeSave) return null;
      activeSave = { generation };
      return activeSave;
    },
    finishSave(operation, saved) {
      if (activeSave !== operation) return false;
      activeSave = null;
      if (inactive()) return false;
      if (saved) savedGeneration = operation.generation;
      return saved && generation === savedGeneration;
    },
    dispose() { disposed = true; activeSave = null; },
  };
}

// Definitions used by the layer bridge belong to the session of their loaded instance.
export function bindWorldDocumentSession(definition, session) {
  if (definition && typeof definition === 'object') owners.set(definition, session);
}
export function markWorldDocumentChanged(definition) {
  owners.get(definition)?.changed();
}
