// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldDocumentSave.mjs
// This module coordinates conditional persistence of a Game View world using the HTML and revision belonging to the loaded instance. It preserves the current editor when a conflict, copy, or failure interrupts the save.

import { validateCreatureWorld } from '/MetaWorld/Creatures/Document.mjs';
import { worldAuthoringAllowed } from '/MetaWorld/WorldAuthoringPermissions.mjs';
import { clearSavedWorldDraft } from './WorldDraftCompletion.mjs';
import { saveDocumentRevision, sameDocumentPath } from '/utils/documentRevision.mjs';
import { buildWorldDefinition, injectWorldDefinitionIntoHtml } from './worldSave.mjs';
import { buildAsciiStl } from './WorldStlSerialization.mjs';
import { worldSaveObservation } from './WorldSaveObservation.mjs';

// Use the same path convention as Game View without changing its document association.
function normalizeWorldPath(filePath) {
  const value = String(filePath || '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/^\.\//, '');
  return value.replace(/^Notebook\//, '');
}

// The saved payload is based on the HTML snapshot whose bytes supplied the revision.
export async function saveCurrentWorldFile({ state, movementState, objects, lights }) {
  if (!worldAuthoringAllowed(movementState)) return false;
  if (String(movementState?.playerMode || 'survival').toLowerCase() !== 'creative') {
    alert('World saving is only available in Creative mode.'); return false;
  }
  const worldPath = normalizeWorldPath(state?.currentWorldPath || window.selectedFilePath || '');
  if (!worldPath || worldPath.startsWith('BuiltIn/')) {
    alert('Select an editable Notebook world before saving.'); return false;
  }
  const snapshot = state?.worldPersistence;
  const isStl = worldPath.toLowerCase().endsWith('.stl');
  const unverified = snapshot?.unverifiedDraft === true && !isStl;
  if (!snapshot || !sameDocumentPath(snapshot.path, worldPath) || (!unverified && !/^[a-f0-9]{64}$/.test(snapshot.revision || '')) || (isStl ? snapshot.kind !== 'stl' : typeof snapshot.sourceHtml !== 'string')) {
    alert('This world has no verified loaded revision. Reopen a supported Notebook world before saving.'); return false;
  }
  if (unverified && !confirm('This restored draft has no original file revision. Try saving it as a new file? If the original path exists, you can save a copy or explicitly replace the current version.')) return false;
  const context = window.VRWorldContext;
  const session = state.worldDocumentSession;
  const operation = session?.beginSave();
  if (session && !operation) { alert('A world save is already in progress.'); return false; }
  let committed = false;
  try {
    const worldDefinition = isStl ? null : buildWorldDefinition({ existingWorldDefinition: state.currentWorldDefinition || context?.currentWorldDefinition || null, objects, lights, movementState });
    if (worldDefinition?.metadata?.creature) validateCreatureWorld(worldDefinition, '/Notebook/' + worldPath);
    const savedSourceHtml = snapshot.sourceHtml;
    const content = isStl ? buildAsciiStl(movementState?.stlVertices) : injectWorldDefinitionIntoHtml(snapshot.sourceHtml, worldDefinition);
    const observed = isStl ? content : worldSaveObservation(worldDefinition);
    const submittedCreature = worldDefinition?.metadata?.creature ? JSON.parse(JSON.stringify(worldDefinition)) : null;
    const result = await saveDocumentRevision({ path: worldPath, sourcePath: worldPath, content }, unverified ? null : snapshot.revision);
    if (result.savedCopy || result.reloaded) return false;
    if (!/^[a-f0-9]{64}$/.test(result.revision || '')) throw Error('Saved revision is unavailable; reopen the world.');
    if (state.disposed || state.worldPersistence !== snapshot || window.VRWorldContext !== context || !sameDocumentPath(state.currentWorldPath, worldPath)) return false;
    let currentMatches = false;
    try {
      const current = isStl ? buildAsciiStl(movementState?.stlVertices) : worldSaveObservation(buildWorldDefinition({ existingWorldDefinition: state.currentWorldDefinition || context?.currentWorldDefinition || null, objects, lights, movementState }));
      currentMatches = current === observed;
    } catch (error) { console.warn('Unable to verify later world edits:', error); }
    if (!currentMatches && session && session.generation === operation.generation) session.changed();
    committed = true;
    const unchanged = (session ? session.finishSave(operation, true) : true) && currentMatches;
    snapshot.revision = result.revision;
    delete snapshot.unverifiedDraft;
    if (isStl) return unchanged;
    snapshot.sourceHtml = content;
    state.onWorldSaved?.(worldPath, content);
    // A creature's baseline is the submitted snapshot, even if newer edits exist.
    const creatureSession = context.creatureDocumentSession;
    creatureSession?.saved(content, submittedCreature);
    if (creatureSession?.dirty) creatureSession.capture();
    else if (unchanged) clearSavedWorldDraft(worldPath, worldDefinition, savedSourceHtml);
    return unchanged && !creatureSession?.dirty;
  } catch (error) {
    console.error('Failed to save world:', error);
    alert(`Failed to save world: ${error.message}`);
    return false;
  } finally {
    if (session && !committed) session.finishSave(operation, false);
  }
}
