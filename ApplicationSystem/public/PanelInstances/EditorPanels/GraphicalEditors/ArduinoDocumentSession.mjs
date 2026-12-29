// Revision-aware document ownership shared by Arduino graphical editor hosts.
import { documentRevision, sameDocumentPath, saveDocumentRevision } from '/utils/documentRevision.mjs';
import { updateToolbarState } from '/panels/createToolbar.mjs';
import { inspectFamilyTextBytes, encodeFamilyText } from './FamilyTextEncoding.mjs';
import { createArduinoDocumentModel } from './ArduinoDocumentModel.mjs';
import { fetchArrayBuffer } from './FamilyEditorCommon.mjs';
import { assertIoTFirmwareCurrent } from './IoTFirmwareConsistency.mjs';

const documents = new Map();
const keyFor = path => String(path || '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/^Notebook\//i, '');
export async function getOpenArduinoDocumentSource(filePath) {
  const pending = documents.get(keyFor(filePath));
  if (!pending) return null;
  const doc = await pending;
  return doc.owners.size ? doc.model.snapshot().text : null;
}
export async function getOpenArduinoDocumentSnapshot(filePath) {
  const pending=documents.get(keyFor(filePath));
  if (!pending) return null;
  const doc=await pending;
  return doc.owners.size ? Object.freeze({...doc.model.snapshot(),identity:doc.identity}) : null;
}
async function acquire(filePath, bytes, initial) {
  const key = keyFor(filePath);
  let promise = documents.get(key);
  if (!promise) {
    promise = (async () => ({ key, filePath, identity:Object.freeze({}), model:createArduinoDocumentModel(initial), revision:bytes === null ? null : await documentRevision(bytes),
      format:inspectFamilyTextBytes(bytes), owners:new Set(), saving:false, logics:new Map(), webs:new Map(), simulation:null, simulationListeners:new Set() }))();
    documents.set(key, promise);
  }
  try { return await promise; }
  catch (error) { if (documents.get(key) === promise) documents.delete(key); throw error; }
}

export async function createArduinoDocumentSession({ filePath, host, textarea, bytes, mode = 'IoTFirmwareEditing', onActivate }) {
  const doc = await acquire(filePath, bytes, textarea.value), token = {}, model = doc.model;
  let disposed = false, applying = false, observed = model.snapshot().version;
  doc.owners.add(token);
  const ownsHost = () => host.isConnected !== false && (!host.dataset?.nvGraphicalEditorPath || host.dataset.nvGraphicalEditorPath === filePath);
  if (!ownsHost()) { doc.owners.delete(token); if (!doc.owners.size) documents.delete(doc.key); throw Error('The editor was replaced while its document was loading.'); }
  textarea.value = model.snapshot().text;
  const isActive = () => !disposed && ownsHost() && window.__nvActiveFamilyTextContext === session &&
    (!host.closest('.panel-cell') || window.activeCell === host.closest('.panel-cell')) && window.activePanel === 'GraphicalEditor' &&
    (!window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(host));
  function publish(snapshot) {
    if (!isActive()) return;
    window.NodevisionState.fileIsDirty = snapshot.dirty;
    updateToolbarState({ fileIsDirty:snapshot.dirty });
  }
  const unsubscribe = model.subscribe((snapshot, origin) => {
    observed = snapshot.version;
    if (origin !== token && textarea.value !== snapshot.text) {
      const previous = textarea.value, start = textarea.selectionStart, end = textarea.selectionEnd, scrollTop = textarea.scrollTop;
      let prefix = 0, oldEnd = previous.length, newEnd = snapshot.text.length;
      while (prefix < oldEnd && prefix < newEnd && previous[prefix] === snapshot.text[prefix]) prefix++;
      while (oldEnd > prefix && newEnd > prefix && previous[oldEnd - 1] === snapshot.text[newEnd - 1]) { oldEnd--; newEnd--; }
      const map = offset => offset <= prefix ? offset : offset >= oldEnd ? offset + newEnd - oldEnd : newEnd;
      applying = true;
      try { textarea.value = snapshot.text; textarea.setSelectionRange(map(start), map(end)); textarea.scrollTop = scrollTop; textarea.dispatchEvent(new Event('input', { bubbles:true })); }
      finally { applying = false; }
    }
    publish(snapshot);
  });
  function onInput() {
    if (applying || disposed) return;
    try { model.change(textarea.value, observed, token); }
    catch (error) { textarea.value = model.snapshot().text; observed = model.snapshot().version; throw error; }
  }
  function onKey(event) {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || !['z', 'y'].includes(event.key.toLowerCase())) return;
    event.preventDefault(); event.shiftKey || event.key.toLowerCase() === 'y' ? session.redo() : session.undo();
  }
  async function performSave(target = filePath, copy = false, fromInspector = false) {
    const maySave = () => isActive() || (fromInspector && !disposed && ownsHost() && window.__nvActiveFamilyTextContext === session && window.NodevisionState?.currentMode === 'IoTFirmwareEditing' && window.NodevisionIoTContext?.canInsert);
    if (!maySave() || doc.saving) return false;
    if (copy && sameDocumentPath(target, filePath)) throw Error('Choose a different path for the copy.');
    const snapshot = model.snapshot(), same = sameDocumentPath(target, filePath);
    doc.saving = true;
    try {
      await assertIoTFirmwareCurrent(snapshot.text, documentRevision);
      if (!maySave()) return false;
      if (!snapshot.dirty && same && doc.revision !== null) return !model.snapshot().dirty;
      const encoded = encodeFamilyText(snapshot.text, doc.format), data = encoded.bytes;
      const revision = await documentRevision(data);
      const result = await saveDocumentRevision({ path:target, ...(same ? { sourcePath:filePath } : {}), content:encoded.content, encoding:'utf8', bom:encoded.bom || false }, same ? doc.revision : null, {
        canInteract:copy ? () => false : maySave,
        onReload:copy ? undefined : async disk => {
          const bytes = await fetchArrayBuffer(filePath), diskRevision = await documentRevision(bytes), format = inspectFamilyTextBytes(bytes);
          if (diskRevision !== disk.revision) throw Error('The disk file changed again; your unsaved edits are still open.');
          if (format.error) throw Error(`${format.error} Your unsaved edits are still open.`);
          model.reload(new TextDecoder().decode(bytes).replace(/\r\n?/g, '\n'), snapshot.version);
          doc.revision = diskRevision; doc.format = format;
        },
      });
      if (result.savedCopy || result.reloaded || result.notSaved) {
        if (copy && result.notSaved) throw Error('The destination already exists or the copy could not be saved. Choose a new path.');
        return false;
      }
      if (same) { doc.revision = revision; doc.format = inspectFamilyTextBytes(data); model.saved(snapshot.text); }
      return copy ? true : same && !model.snapshot().dirty;
    } finally { doc.saving = false; if (!doc.owners.size) documents.delete(doc.key); }
  }
  const getContent = () => model.snapshot().text, save = target => performSave(target), saveCopy = target => performSave(target, true);
  const session = {
    filePath, save, saveCopy, saveFromInspector:() => performSave(filePath, false, true), isActive, canUndo:() => model.snapshot().canUndo, canRedo:() => model.snapshot().canRedo, isDirty:() => model.snapshot().dirty, isSaving:() => doc.saving, getContent,
    replaceFromInspector(next) {
      if (disposed || !ownsHost()) throw Error('The Arduino document is no longer open.');
      if (doc.format.error) throw Error(doc.format.error);
      return model.change(next, observed, null);
    },
    formatError:() => doc.format.error, ownerCount:() => doc.owners.size,
    setLogic(logic) { doc.logics.set(token, logic); },
    getLogic() { return doc.logics.get(token) || [...doc.logics.values()].at(-1) || null; },
    setWeb(web) { doc.webs.set(token, web); },
    getWeb() { return doc.webs.get(token) || [...doc.webs.values()].at(-1) || null; },
    clearWeb(web) { if (doc.webs.get(token) === web) doc.webs.delete(token); },
    prepareLogic(logic) { const previous = doc.simulation?.owner && doc.logics.get(doc.simulation.owner); if (previous && previous !== logic) previous.stop(); },
    clearLogic(logic) { if (doc.logics.get(token) === logic) { doc.logics.delete(token); if (doc.simulation?.owner === token) session.publishSimulation(null, null, null); } },
    publishSimulation(snapshot, model, runtime) {
      if (!snapshot && doc.simulation?.runtime && doc.simulation.owner !== token) return;
      doc.simulation = { snapshot, model, runtime, owner:token };
      for (const listener of [...doc.simulationListeners]) listener(snapshot, model, runtime);
    },
    subscribeSimulation(listener) { doc.simulationListeners.add(listener); if (doc.simulation) listener(doc.simulation.snapshot, doc.simulation.model, doc.simulation.runtime); return () => doc.simulationListeners.delete(listener); },
    undo() { return isActive() && !doc.format.error && model.undo(observed, null); },
    redo() { return isActive() && !doc.format.error && model.redo(observed, null); },
    undoFromInspector() { return !disposed && ownsHost() && window.__nvActiveFamilyTextContext === session && window.NodevisionState?.currentMode === 'IoTFirmwareEditing' && !doc.format.error && model.undo(observed, null); },
    redoFromInspector() { return !disposed && ownsHost() && window.__nvActiveFamilyTextContext === session && window.NodevisionState?.currentMode === 'IoTFirmwareEditing' && !doc.format.error && model.redo(observed, null); },
    activate() {
      const cell = host.closest('.panel-cell');
      if (disposed || !ownsHost() || (cell && window.activeCell && window.activeCell !== cell) ||
          (window.activePanel && window.activePanel !== 'GraphicalEditor') ||
          (window.__nvPanelTabContentIsActive && !window.__nvPanelTabContentIsActive(host))) return false;
      window.__nvActiveFamilyTextContext = session; window.__nvActiveFamilyBinaryContext = null;
      window.__nvMarkdownActivePath = filePath; window.getEditorMarkdown = getContent; window.saveMDFile = save;
      window.NodevisionState.currentMode = mode;
      onActivate?.(session); updateToolbarState({ currentMode:mode, fileIsDirty:model.snapshot().dirty }); return true;
    },
    destroy() {
      if (disposed) return; disposed = true; unsubscribe();
      textarea.removeEventListener('input', onInput); textarea.removeEventListener('keydown', onKey);
      doc.owners.delete(token); if (!doc.owners.size && !doc.saving) documents.delete(doc.key);
      if (host.__nvFamilyTextContext === session) delete host.__nvFamilyTextContext;
      if (window.__nvActiveFamilyTextContext === session) {
        window.__nvActiveFamilyTextContext = null;
        if (window.getEditorMarkdown === getContent) window.getEditorMarkdown = undefined;
        if (window.saveMDFile === save) window.saveMDFile = undefined;
        if (window.__nvMarkdownActivePath === filePath) window.__nvMarkdownActivePath = undefined;
      }
    },
  };
  textarea.addEventListener('input', onInput); textarea.addEventListener('keydown', onKey);
  host.__nvFamilyTextContext = session;
  if (!window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(host)) session.activate();
  return session;
}
