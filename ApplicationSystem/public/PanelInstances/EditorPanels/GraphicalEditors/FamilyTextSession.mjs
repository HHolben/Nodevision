// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/FamilyTextSession.mjs
// This module owns a family text editor's loaded revision, dirty state, save snapshot, and active-session callbacks.
import { documentRevision, sameDocumentPath, saveDocumentRevision } from '/utils/documentRevision.mjs';
import { createGraphicalReload } from '/utils/reloadGraphicalDocument.mjs';
import { updateToolbarState } from '/panels/createToolbar.mjs';

export async function createFamilyTextSession({ filePath, host, textarea, bytes, mode, validate }) {
  let revision = await documentRevision(bytes), dirty = false, disposed = false, saving = false;
  const ownsHost = () => host.isConnected !== false && (!host.dataset?.nvGraphicalEditorPath || host.dataset.nvGraphicalEditorPath === filePath);
  if (!ownsHost()) throw Error('The editor was replaced while its document was loading.');
  const read = () => textarea.value;
  const isActive = () => !disposed && ownsHost() && window.__nvActiveFamilyTextContext === session &&
    (!host.closest('.panel-cell') || window.activeCell === host.closest('.panel-cell')) && window.activePanel === 'GraphicalEditor' &&
    (!window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(host));
  const publish = () => {
    if (!isActive()) return;
    window.NodevisionState.fileIsDirty = dirty;
    updateToolbarState({ fileIsDirty: dirty });
  };
  const onInput = () => { dirty = true; publish(); };
  const save = async (target = filePath) => {
    if (!isActive() || saving) return false;
    const content = read();
    validate?.(content);
    saving = true;
    try {
      const nextRevision = await documentRevision(new TextEncoder().encode(content));
      const same = sameDocumentPath(target, filePath);
      const result = await saveDocumentRevision({ path:target, sourcePath:filePath, content, encoding:'utf8' }, same ? revision : null, {
        onReload:createGraphicalReload(filePath, () => host),
      });
      if (result.savedCopy || result.reloaded || result.notSaved) return false;
      if (same) revision = nextRevision;
      if (same && !disposed && read() === content) dirty = false;
      publish();
      return same && !dirty;
    } finally { saving = false; }
  };
  const session = {
    filePath, isDirty:() => dirty,
    activate() {
      const cell = host.closest('.panel-cell');
      if (disposed || !ownsHost() || (cell && window.activeCell && window.activeCell !== cell) ||
          (window.activePanel && window.activePanel !== 'GraphicalEditor') ||
          (window.__nvPanelTabContentIsActive && !window.__nvPanelTabContentIsActive(host))) return false;
      window.__nvActiveFamilyTextContext = session;
      window.__nvActiveFamilyBinaryContext = null;
      window.__nvMarkdownActivePath = filePath;
      window.getEditorMarkdown = read;
      window.saveMDFile = save;
      window.NodevisionState.currentMode = mode;
      updateToolbarState({ currentMode:mode, fileIsDirty:dirty });
      return true;
    },
    destroy() {
      disposed = true;
      textarea.removeEventListener('input', onInput);
      if (host.__nvFamilyTextContext === session) delete host.__nvFamilyTextContext;
      if (window.__nvActiveFamilyTextContext === session) {
        window.__nvActiveFamilyTextContext = null;
        if (window.getEditorMarkdown === read) window.getEditorMarkdown = undefined;
        if (window.saveMDFile === save) window.saveMDFile = undefined;
        if (window.__nvMarkdownActivePath === filePath) window.__nvMarkdownActivePath = undefined;
      }
    },
  };
  textarea.addEventListener('input', onInput);
  host.__nvFamilyTextContext = session;
  if (!window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(host)) session.activate();
  return session;
}
