// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFrameDocument.mjs
// This module coordinates canonical source, the frame projection and revision-checked saves for one basic editor session.

import { createHtmlControlledProjection } from './HtmlControlledProjection.mjs';
import { cloneHtmlBodyForSave } from './HtmlBodySerialization.mjs';
import { createHtmlFrameBindings } from './HtmlFrameBindings.mjs';
import { createHtmlFrameReplacement } from './HtmlFrameReplacement.mjs';
import { createHtmlFrameHistory } from './HtmlFrameHistory.mjs';
import { createConfinedHtmlCanonical } from './HtmlConfinedCanonical.mjs';
import { notifyHtmlFrameChange, readHtmlFrameSnapshot } from './HtmlFrameSnapshot.mjs';
import { createHtmlFrameProjection } from './HtmlFrameProjection.mjs';
import { replayHtmlFrameEntry } from './HtmlFrameReplay.mjs';
import { createHtmlFrameValidation } from './HtmlFrameValidation.mjs';
import { createHtmlFrameStyle } from './HtmlFrameStyle.mjs';
import { createHtmlFrameReadProjection } from './HtmlFrameReadProjection.mjs';
import { documentRevision, sameDocumentPath, saveDocumentRevision } from '/utils/documentRevision.mjs';
import { normalizeNotebookFilePath, toNotebookAssetUrl } from '/utils/notebookPath.mjs';
import { createHtmlImageResources, collectHtmlImageReferences, htmlImageDocumentBase } from './HtmlImageResources.mjs';
import { createHtmlFrameAttributes } from './HtmlFrameAttributes.mjs';

export function createHtmlFrameDocument(surface, path, options = {}) {
  const makeSource = options.createSource || createHtmlControlledProjection;
  const makeCanonical = Object.hasOwn(options, 'createCanonical') ? options.createCanonical : createConfinedHtmlCanonical;
  const cloneBody = options.cloneBody || cloneHtmlBodyForSave;
  const digest = options.digest || documentRevision;
  const saveRevision = options.saveRevision || saveDocumentRevision;
  const request = options.request || fetch;
  let source, prepared, observer, native, projection, savedCanonical, diskRevision, syncError, releaseBindings, resources;
  let state = 'new', revision = 0, savedRevision = 0, saving = false, uncommitted = false;
  const history = createHtmlFrameHistory(replay);
  const current = () => {
    if (state === 'disposed') throw new Error('The frame editor is disposed.');
    surface.assertCurrent();
  };
  const content = () => (prepared?.canonical || source.canonical).html();
  const report = () => notifyHtmlFrameChange(options.onChange,
    saving || state === 'replacing' || state === 'replacement-failed' || uncommitted || Boolean(syncError) || Boolean(native?.pending) || content() !== savedCanonical, syncError);
  function bookmark() {
    try { const selection = options.getSelection?.(); selection?.capture(); return selection?.bookmark() || null; }
    catch { return null; }
  }
  const validation = createHtmlFrameValidation({ path, content, originalContent: () => prepared?.originalContent ?? source.originalContent });
  const validate = validation.validate;
  const readProjection = createHtmlFrameReadProjection({ current, surface, source: () => source, cloneBody, validate });
  function reject(error) { if (state === 'disposed') return; syncError = error; uncommitted = true; report(); }
  function warnHistory(retained) {
    if (retained === false) {
      try { options.onUnsupported?.(new Error('The change was committed, but it exceeded the undo history limit.')); } catch {}
    }
  }
  function observeUnexpected(records) { if (state !== 'disposed') native ? native.mutations(records) : reject(new Error('The editing projection changed unexpectedly.')); }
  function transaction(node, operation, apply, restore, record = true, beforeSelection = bookmark(), group = null) {
    const id = source.canonical.idForProjection(node);
    if (!id) throw new Error('The selected node has no canonical source association.');
    let nextProjection, changed;
    try {
      changed = source.canonical.transact({ ...operation, id }, () => {
        apply(); nextProjection = readProjection();
      }, validate);
    } catch (error) {
      try { restore(); } catch (restoreError) { reject(restoreError); }
      observer?.takeRecords(); native?.clear(); throw error;
    }
    projection = nextProjection; observer?.takeRecords(); native?.clear();
    validation.update();
    uncommitted = false; syncError = null;
    let retained = true;
    if (changed) {
      revision++;
      if (record) retained = history.record({ ...(source.canonical.projectionForId ? {} : { node }), id,
        type: operation.type, name: operation.name, before: operation.expected, after: operation.value,
        beforeSelection, afterSelection: bookmark(), group });
    }
    report();
    warnHistory(retained);
    return content();
  }
  function nativeCommit(node, before, selection, type) {
    const value = node.data;
    transaction(node, { type: 'text', value, expected: before }, () => {}, () => {}, true, selection, type);
  }
  function bindFrame(content = prepared?.originalContent) {
    const bindings = createHtmlFrameBindings({ surface, makeSource, prepared, content, resources, setSource: value => { source = value; },
      readProjection, Observer: options.MutationObserver, observeUnexpected, html, bookmark, nativeCommit, reject,
      unsupported: error => options.onUnsupported?.(error), setText });
    ({ source, observer, native, projection } = bindings);
    releaseBindings = bindings.dispose;
  }
  async function open() {
    if (state !== 'new') throw new Error('The HTML document session has already been opened.');
    state = 'opening';
    try {
      const url = toNotebookAssetUrl(normalizeNotebookFilePath(path));
      const response = await request(url, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`Could not open document (HTTP ${response.status}).`);
      const bytes = await response.arrayBuffer();
      const hash = await digest(bytes);
      if (state === 'disposed') throw new Error('The frame editor is disposed.');
      if (makeCanonical) {
        prepared = makeCanonical(new TextDecoder().decode(bytes));
        validate(content()); savedCanonical = content(); diskRevision = hash;
        resources = (options.createImageResources || createHtmlImageResources)(path, { request, baseUrl: htmlImageDocumentBase(prepared.head, path) });
        try { await resources.prepare(collectHtmlImageReferences(prepared.body)); }
        catch (error) { if (state === 'disposed') throw error; console.warn('Unable to authorize some HTML images:', error); }
      }
      if (state === 'disposed') throw new Error('The frame editor is disposed.');
      surface.start?.();
      await surface.ready; current(); surface.setBase(url);
      bindFrame(new TextDecoder().decode(bytes)); validate(content()); savedCanonical = content(); diskRevision = hash;
      state = 'open';
    } catch (error) {
      if (state !== 'disposed') state = 'failed';
      throw error;
    }
  }
  function html() {
    return readHtmlFrameSnapshot({ current, state, observer, hasSource: Boolean(source), projection, native, syncError,
      uncommitted, content, readProjection, markUncommitted() { uncommitted = true; report(); },
      markCommitted() { uncommitted = false; } });
  }
  function setText(node, value, record = true) {
    current();
    const root = surface.root();
    if (!node || node.nodeType !== 3 || !root.contains(node) || typeof value !== 'string') throw new Error('A text node in this editor is required.');
    if (node.parentElement?.closest('[contenteditable="false"]')) throw new Error('This content is not editable.');
    html();
    const before = node.data;
    return transaction(node, { type: 'text', value, expected: before }, () => { node.data = value; }, () => { node.data = before; }, record);
  }
  const { setAttribute, setImageAttribute, setTitle } = createHtmlFrameAttributes({ current, surface, html, transaction,
    getSource: () => source, getResources: () => resources, getRevision: () => revision });
  const styles = createHtmlFrameStyle({ current, root: () => surface.root(), snapshot: html, transaction, source: () => source });
  function replay(entry, direction) {
    return replayHtmlFrameEntry(entry, direction, { source, projectionOps, setText, setTitle, setAttribute, setStyleRaw: styles.replay, getStyle: styles.authored, getSelection: options.getSelection });
  }
  function recordStructure(entry, record) { revision++; const retained = record ? history.record(entry) : true; report(); warnHistory(retained); }
  const projectionOps = createHtmlFrameProjection({ current, get state() { return state; },
    get prepared() { return prepared; }, get source() { return source; }, get native() { return native; },
    get observer() { return observer; }, root: () => surface.root(), snapshot: html, content, validate, readProjection,
    history, bookmark, selection: () => options.getSelection?.(), reject, recordStructure,
    withOperation: validation.withOperation,
    install(value) { projection = value; uncommitted = false; syncError = null; report(); },
    recordMove({ id, before, after, record }) {
      recordStructure({ id, type: 'reorder', before, after }, record);
    } });
  async function save(targetPath = path) {
    if (state === 'disposed') throw new Error('The frame editor is disposed.');
    if (state === 'replacing' || state === 'replacement-failed') throw new Error('The editing frame requires recovery before saving.');
    if (!sameDocumentPath(targetPath, path)) throw new Error('The frame editor cannot save into a different document.');
    if (saving) throw new Error('A save is already in progress.');
    saving = true;
    try {
      report();
      const value = html(), snapshot = revision;
      history.boundary();
      const nextRevision = await digest(new TextEncoder().encode(value));
      if (state === 'disposed') throw new Error('The frame editor is disposed.');
      const result = await saveRevision({ path: targetPath, sourcePath: path, content: value, editorKind: 'html-wysiwyg' }, diskRevision);
      if (result.savedCopy || result.reloaded || result.notSaved || state === 'disposed') return result;
      if (!result.success) throw new Error('The document save did not complete.');
      diskRevision = nextRevision; savedCanonical = value; savedRevision = snapshot;
      try {
        const records = observer?.takeRecords() || [];
        if (native?.pending) native.mutations(records);
        else if (readProjection() !== projection || records.length) uncommitted = true;
      } catch {
        try { html(); } catch { uncommitted = true; }
      }
      report();
      return result;
    } finally {
      saving = false;
      if (state !== 'disposed' && source?.canonical) report();
    }
  }
  const replaceFrame = createHtmlFrameReplacement({ surface, disposed: () => state === 'disposed', bind() { surface.setBase(toNotebookAssetUrl(normalizeNotebookFilePath(path))); bindFrame(); },
    begin() {
      if (saving || !surface.replace || !source?.snapshot || !['open', 'replacement-failed'].includes(state)) throw new Error('The frame cannot be replaced now.');
      if (state === 'open') html();
      history.boundary(); state = 'replacing'; releaseBindings?.(); observer = null; native = null; source.dispose(); report();
    },
    complete() { state = 'open'; uncommitted = false; syncError = null; report(); },
    fail(error) { state = 'replacement-failed'; syncError = error; report(); } });
  return Object.freeze({ open, html, save, replaceFrame, setText, setTitle, setAttribute, setImageAttribute, setStyle: styles.setStyle, rebuildProjection: projectionOps.rebuild, reorder: projectionOps.reorder,
    remove: projectionOps.remove, duplicate: projectionOps.duplicate, insert: projectionOps.insert, move: projectionOps.move,
    inspect: projectionOps.inspect, history,
    recoveryHtml() { if (state === 'disposed' || !(prepared?.canonical || source?.canonical)) throw new Error('No canonical HTML document is available.'); return content(); },
    get revision() { return revision; }, get savedRevision() { return savedRevision; },
    get isSaving() { return saving; },
    get isDirty() {
      const records = observer?.takeRecords() || [];
      if (native?.pending) native.mutations(records);
      else if (records.length) { uncommitted = true; report(); }
      return saving || state === 'replacing' || state === 'replacement-failed' || uncommitted || Boolean(syncError) || Boolean(native?.pending) || Boolean((prepared || source) && content() !== savedCanonical);
    },
    dispose() { if (state === 'disposed') return; state = 'disposed'; releaseBindings?.(); history.dispose(); source?.dispose(); resources?.dispose(); prepared?.dispose(); } });
}
