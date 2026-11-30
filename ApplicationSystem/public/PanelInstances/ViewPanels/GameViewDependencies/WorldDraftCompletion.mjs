// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldDraftCompletion.mjs
// This module clears a retained world draft only when the successfully saved definition matches that draft. A different retained draft remains available for recovery.

import { clearWorldDraft, readWorldDraft, readWorldDraftSource } from '../../../MetaWorld/WorldDocumentDrafts.mjs';
import { worldSaveObservation } from './WorldSaveObservation.mjs';

export function clearSavedWorldDraft(path, savedDefinition, savedSourceHtml) {
  if (readWorldDraftSource(path) !== savedSourceHtml) return false;
  const draft = readWorldDraft(path, '', { allowSourceChange: true });
  if (!draft || worldSaveObservation(draft) !== worldSaveObservation(savedDefinition)) return false;
  clearWorldDraft(path);
  return true;
}
