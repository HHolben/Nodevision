// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/CodeEditorParts/ReloadCodeDocument.mjs
// This module reloads a source editor from an explicitly confirmed disk snapshot. It retains the snapshot's revision and encoding within the owning editor session.
import { moduleState } from './ModuleState.mjs';
import { markEditorClean } from './ShowCommonVarOverlay.mjs';

// Reject a stale editor before replacing any unsaved buffer.
export function createSourceReload(session) {
  return async data => {
    if (moduleState.editorInstance !== session.editor || typeof data?.content !== 'string') throw Error('The source editor changed; reopen it before reloading.');
    session.editor.setValue(data.content);
    session.diskRevision = data.revision;
    session.encoding = moduleState.currentLoadedEncoding = data.encoding || 'utf8';
    session.bom = moduleState.currentLoadedBom = Boolean(data.bom);
    window.currentFileEncoding = session.encoding; window.currentFileBom = session.bom;
    markEditorClean();
  };
}
