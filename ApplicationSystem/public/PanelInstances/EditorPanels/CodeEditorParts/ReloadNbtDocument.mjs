// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/CodeEditorParts/ReloadNbtDocument.mjs
// This module reloads confirmed NBT disk contents and their matching binary revision into the owning source editor.
import { moduleState } from './ModuleState.mjs';
import { loadNbtCodeContent } from './TagIdFromName.mjs';
import { markEditorClean } from './ShowCommonVarOverlay.mjs';

// Fetch and parse before replacing the editor so a failed reload preserves unsaved work.
export function createNbtReload(session) {
  return async () => {
    const version = session.editor.getModel?.()?.getAlternativeVersionId?.();
    const data = await loadNbtCodeContent(session.filePath);
    if (moduleState.editorInstance !== session.editor || (version !== undefined && version !== session.editor.getModel?.()?.getAlternativeVersionId?.())) throw Error('The NBT editor changed; reopen it before reloading.');
    session.editor.setValue(data.content);
    session.diskRevision = data.revision;
    session.nbtWasGzip = moduleState.currentLoadedNbtWasGzip = data.gzip;
    markEditorClean();
  };
}
