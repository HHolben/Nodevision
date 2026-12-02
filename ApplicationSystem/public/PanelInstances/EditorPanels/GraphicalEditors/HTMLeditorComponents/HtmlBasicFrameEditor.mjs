// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlBasicFrameEditor.mjs
// This module provides an explicitly selected basic frame editor while advanced legacy editing remains separate.

import { createHtmlEditingSurface } from './HtmlEditingSurface.mjs';
import { createHtmlFrameDocument } from './HtmlFrameDocument.mjs';
import { createHtmlEditorSelection } from './HtmlEditorSelection.mjs';
import { createHtmlFrameLayers } from './HtmlFrameLayers.mjs';
import { createHtmlFrameImageControl } from './HtmlFrameImageControl.mjs';
import { activateHtmlPropertiesContext, removeHtmlPropertiesContext } from '/PanelInstances/Common/HtmlProperties/HtmlPropertiesContexts.mjs';

export function mountBasicHtmlFrameEditor(path, container) {
  const owner = container.ownerDocument;
  const controls = owner.createElement('div');
  const label = owner.createElement('span');
  const save = owner.createElement('button');
  const recovery = owner.createElement('button');
  const rebuild = owner.createElement('button');
  const replace = owner.createElement('button');
  const undo = owner.createElement('button'), redo = owner.createElement('button');
  const insertImage = owner.createElement('button');
  const status = owner.createElement('span');
  const viewport = owner.createElement('div');
  const shell = owner.createElement('div');
  label.textContent = 'Isolated basic editor: single-node typing, plain-text paste, images and limited Layers editing are available. Media, custom elements and most authored styles are inactive; multiline paste, composition and advanced tools are unavailable. ';
  save.type = 'button'; save.textContent = 'Save'; save.disabled = true;
  recovery.type = 'button'; recovery.textContent = 'Show committed HTML for recovery'; recovery.hidden = true;
  rebuild.type = 'button'; rebuild.textContent = 'Discard uncommitted frame changes and rebuild'; rebuild.disabled = true;
  replace.type = 'button'; replace.textContent = 'Replace unavailable frame'; replace.hidden = true;
  undo.type = redo.type = 'button'; undo.textContent = 'Undo'; redo.textContent = 'Redo';
  insertImage.type = 'button'; insertImage.textContent = 'Insert image'; insertImage.disabled = true;
  undo.disabled = redo.disabled = true;
  status.setAttribute('role', 'status'); status.textContent = 'Opening document…';
  controls.append(label, save, status, recovery, undo, redo, rebuild, replace, insertImage);
  shell.style.cssText = 'display:flex;flex-direction:column;width:100%;height:100%;min-height:0';
  viewport.style.cssText = 'flex:1;min-height:0';
  shell.append(controls, viewport);
  container.replaceChildren(shell);
  let disposed = false, invalidated = false, selection, layers, layerRoot;
  function publishLayers(provider) {
    if (window.HTMLLayersContext === provider) return;
    window.HTMLLayersContext = provider;
    window.dispatchEvent?.(new CustomEvent('nv-html-layers-provider-changed'));
  }
  function releaseLayers() {
    const previous = layers;
    layers?.dispose(); layers = null;
    if (layerRoot && layerRoot.__nvHtmlSelection === selection) delete layerRoot.__nvHtmlSelection;
    layerRoot = null;
    if (previous && window.HTMLLayersContext === previous) publishLayers(null);
  }
  const surface = createHtmlEditingSurface(viewport, { lazy: true, onInvalidated() {
    invalidated = true;
    replace.hidden = false;
    releaseLayers();
    removeHtmlPropertiesContext(context);
    selection?.dispose(); selection = null;
    undo.disabled = redo.disabled = rebuild.disabled = insertImage.disabled = true; recovery.hidden = false;
    try { model.html(); save.disabled = false; } catch { save.disabled = true; }
    status.textContent = save.disabled ? 'Editing frame navigated. Uncommitted changes prevent Save; committed HTML can be recovered below.' :
      'Editing frame navigated. Committed HTML can still be saved or recovered below.';
  } });
  const model = createHtmlFrameDocument(surface, path, { onChange: (dirty, error) => {
    if (!invalidated) status.textContent = error ? `Unable to synchronize edits: ${error.message}` : dirty ? 'Unsaved changes.' : 'Saved.';
    if (error) recovery.hidden = false;
    if (window.__nvActiveHtmlEditorContext === context && window.NodevisionState) window.NodevisionState.fileIsDirty = dirty;
  }, onUnsupported: error => { status.textContent = error.message; }, getSelection: () => selection });
  const cell = container.closest?.('.panel-cell');
  const context = {
    kind: 'html', filePath: path, ownsRevisionSave: true, isolatedProperties: true,
    get editorElement() { return surface.root(); },
    get isDirty() { return model.isDirty; },
    get isSaving() { return model.isSaving; },
    getHTML: () => model.html(),
    getRecoveryHTML: () => model.recoveryHtml(),
    history: model.history,
    getEditorElement: () => surface.root(),
    setText: (node, value) => model.setText(node, value),
    setTitle: (element, value) => model.setTitle(element, value),
    setAttribute: (element, name, value) => model.setAttribute(element, name, value),
    setImageAttribute: (element, name, value) => model.setImageAttribute(element, name, value),
    setStyle: (element, name, value) => model.setStyle(element, name, value),
    inspect: element => model.inspect(element),
    get selection() { return selection; },
    async save(target) { const result = await model.save(target); return disposed ? false : result; },
    deactivate() {
      if (window.__nvActiveHtmlEditorContext === context) window.__nvActiveHtmlEditorContext = null;
      if (layers && window.HTMLLayersContext === layers) publishLayers(null);
      removeHtmlPropertiesContext(context);
    },
    activate() {
      if (disposed) return false;
      if (window.__nvPanelTabContentIsActive && !window.__nvPanelTabContentIsActive(container)) return false;
      window.__nvActiveHtmlEditorContext = context;
      if (layers) publishLayers(layers);
      if (selection) activateHtmlPropertiesContext(context);
      window.NodevisionState = window.NodevisionState || {};
      Object.assign(window.NodevisionState, { currentMode: 'HTMLediting', selectedFile: path, activeEditorFilePath: path, fileIsDirty: model.isDirty });
      return true;
    }
  };
  container.__nvHtmlEditorContext = context;
  if (cell) cell.__nvHtmlEditorContext = context;
  function bindFrameUI() {
      const doc = surface.document(), root = surface.root();
      selection = createHtmlEditorSelection(root);
      layerRoot = root; root.__nvHtmlSelection = selection;
      layers = createHtmlFrameLayers(root, selection, () => surface.assertCurrent(), {
        reorder: (node, before) => model.reorder(node, before), remove: node => model.remove(node), duplicate: node => model.duplicate(node),
        insert: (parent, kind, value, before) => model.insert(parent, kind, value, before), move: (node, parent, before) => model.move(node, parent, before),
        onError: error => { status.textContent = error.message; }
      });
      surface.listen(doc, 'focusin', context.activate, true);
      surface.listen(doc, 'keydown', event => {
        if (event.isComposing || !(event.ctrlKey || event.metaKey)) return;
        const key = event.key?.toLowerCase();
        if (key === 'z' || key === 'y') {
          event.preventDefault(); event.stopPropagation();
          runHistory(key === 'y' || event.shiftKey ? 'redo' : 'undo');
          return;
        }
        if (key !== 's') return;
        event.preventDefault(); context.activate();
        if (typeof window.saveCurrentFile === 'function') window.saveCurrentFile();
        else status.textContent = 'The application Save command is unavailable; use this editor’s Save button.';
      }, true);
      surface.listen(doc, 'click', event => { if (event.target?.closest?.('a, area')) event.preventDefault(); }, true);
      surface.listen(doc, 'submit', event => event.preventDefault(), true);
      surface.listen(doc, 'drop', event => event.preventDefault(), true);
      save.disabled = undo.disabled = redo.disabled = rebuild.disabled = insertImage.disabled = false; status.textContent = 'Ready.';
      context.activate();
  }
  const ready = (async () => {
    try {
      await model.open();
      if (disposed) return;
      bindFrameUI();
    } catch (error) {
      if (!disposed) {
        releaseLayers(); selection?.dispose(); selection = null;
        save.disabled = undo.disabled = redo.disabled = true;
        try { model.recoveryHtml(); recovery.hidden = false; } catch {}
        status.textContent = `Unable to open the isolated editor: ${error.message}`;
      }
    }
  })();
  const saveClicked = async () => {
    save.disabled = true;
    try {
      const result = await model.save();
      if (!disposed && result?.savedCopy) status.textContent = `Saved a copy: ${result.savedCopy}`;
    } catch (error) { if (!disposed) status.textContent = `Save failed: ${error.message}`; }
    finally { if (!disposed) { try { model.html(); save.disabled = false; } catch { save.disabled = true; } } }
  };
  save.addEventListener('click', saveClicked);
  function runHistory(direction) {
    try {
      context.activate();
      if (!model.history[direction]()) status.textContent = `Nothing to ${direction}.`;
    } catch (error) { status.textContent = `${direction === 'undo' ? 'Undo' : 'Redo'} failed: ${error.message}`; }
  }
  const undoClicked = () => runHistory('undo'), redoClicked = () => runHistory('redo');
  undo.addEventListener('click', undoClicked); redo.addEventListener('click', redoClicked);
  const insertImageClicked = createHtmlFrameImageControl(surface, () => selection, model, status);
  insertImage.addEventListener('click', insertImageClicked);
  const showRecovery = () => {
    try {
      const text = owner.createElement('textarea');
      text.readOnly = true; text.value = model.recoveryHtml();
      text.setAttribute('aria-label', 'Committed HTML for recovery');
      text.style.cssText = 'width:100%;min-height:10em';
      controls.append(text); recovery.hidden = true;
      status.textContent = 'Copy this committed HTML to a safe place. Uncommitted visible edits are not included.';
    } catch (error) { status.textContent = `Recovery unavailable: ${error.message}`; }
  };
  recovery.addEventListener('click', showRecovery);
  const rebuildClicked = () => {
    try { model.rebuildProjection(); status.textContent = 'The editing frame was rebuilt from committed HTML.'; }
    catch (error) { status.textContent = `Rebuild failed: ${error.message}`; recovery.hidden = false; }
  };
  rebuild.addEventListener('click', rebuildClicked);
  const replaceClicked = async () => {
    replace.disabled = true; save.disabled = true; status.textContent = 'Replacing editing frame…';
    try {
      await model.replaceFrame();
      if (disposed) return;
      invalidated = false; bindFrameUI(); replace.hidden = true;
      status.textContent = 'Editing frame replaced. Selection was cleared; committed edits and history were retained.';
    } catch (error) {
      if (!disposed) { recovery.hidden = false; status.textContent = `Frame replacement failed: ${error.message}`; }
    } finally { if (!disposed) replace.disabled = false; }
  };
  replace.addEventListener('click', replaceClicked);
  return Object.freeze({ ready, get isDirty() { return model.isDirty; }, dispose() {
    if (disposed) return;
    disposed = true; save.removeEventListener('click', saveClicked); recovery.removeEventListener('click', showRecovery); rebuild.removeEventListener('click', rebuildClicked); replace.removeEventListener('click', replaceClicked);
    undo.removeEventListener('click', undoClicked); redo.removeEventListener('click', redoClicked); insertImage.removeEventListener('click', insertImageClicked); releaseLayers(); removeHtmlPropertiesContext(context); selection?.dispose(); model.dispose(); surface.dispose();
    if (container.__nvHtmlEditorContext === context) container.__nvHtmlEditorContext = null;
    if (cell?.__nvHtmlEditorContext === context) cell.__nvHtmlEditorContext = null;
    if (window.__nvActiveHtmlEditorContext === context) window.__nvActiveHtmlEditorContext = null;
  } });
}
