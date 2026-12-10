// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/FamilyBinarySession.mjs
// This module owns a replacement editor's loaded revision, selected bytes, active save callback, and dirty state.
import { documentRevision, sameDocumentPath, saveDocumentRevision } from '/utils/documentRevision.mjs';
import { createGraphicalReload } from '/utils/reloadGraphicalDocument.mjs';
import { updateToolbarState } from '/panels/createToolbar.mjs';

export async function createFamilyBinarySession({ filePath, host, bytes, mode, content, onSaved }) {
  let revision = await documentRevision(bytes), dirty = false, disposed = false, saving = false, hasSelection = false;
  let selectionVersion = 0;
  const ownsHost = () => host.isConnected !== false && (!host.dataset?.nvGraphicalEditorPath || host.dataset.nvGraphicalEditorPath === filePath);
  if (!ownsHost()) throw Error('The editor was replaced while its document was loading.');
  const active = () => !disposed && ownsHost() && window.__nvActiveFamilyBinaryContext === session &&
    (!host.closest('.panel-cell') || window.activeCell === host.closest('.panel-cell')) && window.activePanel === 'GraphicalEditor' &&
    (!window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(host));
  const publish = () => {
    if (!active()) return;
    window.NodevisionState.fileIsDirty = dirty;
    updateToolbarState({ fileIsDirty:dirty });
  };
  const save = async (target = filePath) => {
    if (!active() || saving) return false;
    if (!hasSelection) throw Error('No replacement file selected.');
    const snapshot = content(target), savedVersion = selectionVersion;
    saving = true;
    try {
      const binary = atob(snapshot), data = Uint8Array.from(binary, character => character.charCodeAt(0));
      const nextRevision = await documentRevision(data), same = sameDocumentPath(target, filePath);
      const result = await saveDocumentRevision({ path:target, ...(same ? { sourcePath:filePath } : {}), content:snapshot, encoding:'base64', mimeType:'application/octet-stream' }, same ? revision : null, {
        canInteract:active,
        onReload:createGraphicalReload(filePath, () => host),
      });
      if (result.savedCopy || result.reloaded || result.notSaved) return false;
      if (same) revision = nextRevision;
      if (same && !disposed) {
        dirty = selectionVersion === savedVersion ? false : hasSelection;
        if (active()) onSaved?.();
      }
      publish();
      return same && !dirty;
    } finally { saving = false; }
  };
  const session = {
    filePath, save, isDirty:() => dirty,
    changed() { if (!disposed) { selectionVersion++; hasSelection = true; dirty = true; publish(); } },
    cleared() { if (!disposed) { selectionVersion++; hasSelection = false; dirty = saving; publish(); } },
    activate() {
      const cell = host.closest('.panel-cell');
      if (disposed || !ownsHost() || (cell && window.activeCell && window.activeCell !== cell) ||
          (window.activePanel && window.activePanel !== 'GraphicalEditor') ||
          (window.__nvPanelTabContentIsActive && !window.__nvPanelTabContentIsActive(host))) return false;
      window.__nvActiveFamilyBinaryContext = session;
      window.__nvActiveFamilyTextContext = null;
      window.getEditorMarkdown = undefined;
      window.saveMDFile = undefined;
      window.__nvMarkdownActivePath = undefined;
      window.__nvWysiwygActivePath = filePath;
      window.saveWYSIWYGFile = save;
      window.NodevisionState.currentMode = mode;
      updateToolbarState({ currentMode:mode, fileIsDirty:dirty });
      return true;
    },
    destroy() {
      disposed = true;
      if (host.__nvFamilyBinaryContext === session) delete host.__nvFamilyBinaryContext;
      if (window.__nvActiveFamilyBinaryContext === session) {
        window.__nvActiveFamilyBinaryContext = null;
        if (window.saveWYSIWYGFile === save) window.saveWYSIWYGFile = undefined;
        if (window.__nvWysiwygActivePath === filePath) window.__nvWysiwygActivePath = undefined;
      }
    },
  };
  host.__nvFamilyBinaryContext = session;
  if (!window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(host)) session.activate();
  return session;
}
