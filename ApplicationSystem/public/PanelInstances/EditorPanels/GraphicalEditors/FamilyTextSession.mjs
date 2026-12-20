// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/FamilyTextSession.mjs
// This module owns a family text editor's loaded revision, dirty state, save snapshot, and active-session callbacks.
import { documentRevision, sameDocumentPath, saveDocumentRevision } from '/utils/documentRevision.mjs';
import { createGraphicalReload } from '/utils/reloadGraphicalDocument.mjs';
import { updateToolbarState } from '/panels/createToolbar.mjs';
import { inspectFamilyTextBytes, encodeFamilyText } from './FamilyTextEncoding.mjs';

export async function createFamilyTextSession({ filePath, host, textarea, bytes, mode, validate, onActivate, onReplacementCleared, prepareSave, getLiveContent, onSaved }) {
  let revision = bytes === null ? null : await documentRevision(bytes), dirty = false, disposed = false, saving = false;
  let replacement = null, version = 0, persistedDisplay = textarea.value;
  let format = inspectFamilyTextBytes(bytes);
  const ownsHost = () => host.isConnected !== false && (!host.dataset?.nvGraphicalEditorPath || host.dataset.nvGraphicalEditorPath === filePath);
  if (!ownsHost()) throw Error('The editor was replaced while its document was loading.');
  const read = () => textarea.value;
  const getContent = getLiveContent || read;
  const isActive = () => !disposed && ownsHost() && window.__nvActiveFamilyTextContext === session &&
    (!host.closest('.panel-cell') || window.activeCell === host.closest('.panel-cell')) && window.activePanel === 'GraphicalEditor' &&
    (!window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(host));
  const publish = () => {
    if (!isActive()) return;
    window.NodevisionState.fileIsDirty = dirty;
    updateToolbarState({ fileIsDirty: dirty });
  };
  const onInput = () => {
    if (replacement) { replacement = null; onReplacementCleared?.('edited'); }
    version++; dirty = true; publish();
  };
  const performSave = async (target = filePath, copy = false) => {
    if (!isActive() || saving) return false;
    if (copy && sameDocumentPath(target, filePath)) throw Error('Choose a different path for the copy.');
    if (!dirty && !replacement && revision !== null && sameDocumentPath(target, filePath) && read() === persistedDisplay) return true;
    prepareSave?.();
    const selected = replacement, textSnapshot = read(), content = selected ? selected.base64 : textSnapshot, savedVersion = version;
    if (!selected) validate?.(content);
    saving = true;
    try {
      const encoded = selected ? null : encodeFamilyText(content, format);
      const data = selected ? Uint8Array.from(atob(content), character => character.charCodeAt(0)) : encoded.bytes;
      const nextRevision = await documentRevision(data);
      const same = sameDocumentPath(target, filePath);
      const result = await saveDocumentRevision({ path:target, ...(same ? { sourcePath:filePath } : {}), content:selected ? content : encoded.content, encoding:selected ? 'base64' : 'utf8', bom:encoded?.bom || false }, same ? revision : null, {
        canInteract:copy ? () => false : isActive,
        onReload:createGraphicalReload(filePath, () => host),
      });
      if (result.savedCopy || result.reloaded || result.notSaved) {
        if (copy && result.notSaved) throw Error('The destination already exists or the copy could not be saved. Choose a new path.');
        return false;
      }
      if (same) {
        revision = nextRevision;
        format = inspectFamilyTextBytes(data);
        persistedDisplay = selected ? new TextDecoder().decode(data).replace(/\r\n?/g, '\n') : content;
        if (!disposed && version === savedVersion && read() === textSnapshot) {
          if (selected) { textarea.value = persistedDisplay; replacement = null; onReplacementCleared?.('saved'); }
          dirty = false;
        } else if (!disposed) {
          dirty = true;
          if (replacement) replacement.previousDirty = true;
        }
      }
      publish();
      if (same && !disposed) {
        try { onSaved?.({ content, clean:!dirty }); }
        catch (error) { console.error('Document saved, but its editor could not refresh:', error); }
      }
      return copy ? true : same && !dirty;
    } finally { saving = false; }
  };
  const save = target => performSave(target);
  const saveCopy = target => performSave(target, true);
  const session = {
    filePath, save, saveCopy, isActive, isDirty:() => dirty, isSaving:() => saving, getContent, formatError:() => format.error,
    selectReplacement(base64) {
      if (!isActive()) return false;
      replacement = { base64, previousDirty:replacement?.previousDirty ?? dirty };
      version++; dirty = true; publish(); return true;
    },
    cancelReplacement() {
      if (!isActive() || !replacement) return false;
      dirty = replacement.previousDirty; replacement = null; version++;
      onReplacementCleared?.('cancelled'); publish(); return true;
    },
    activate() {
      const cell = host.closest('.panel-cell');
      if (disposed || !ownsHost() || (cell && window.activeCell && window.activeCell !== cell) ||
          (window.activePanel && window.activePanel !== 'GraphicalEditor') ||
          (window.__nvPanelTabContentIsActive && !window.__nvPanelTabContentIsActive(host))) return false;
      window.__nvActiveFamilyTextContext = session;
      window.__nvActiveFamilyBinaryContext = null;
      window.__nvMarkdownActivePath = filePath;
      window.getEditorMarkdown = getContent;
      window.saveMDFile = save;
      window.NodevisionState.currentMode = mode;
      updateToolbarState({ currentMode:mode, fileIsDirty:dirty });
      onActivate?.(session);
      return true;
    },
    destroy() {
      disposed = true;
      textarea.removeEventListener('input', onInput);
      if (host.__nvFamilyTextContext === session) delete host.__nvFamilyTextContext;
      if (window.__nvActiveFamilyTextContext === session) {
        window.__nvActiveFamilyTextContext = null;
        if (window.getEditorMarkdown === getContent) window.getEditorMarkdown = undefined;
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
