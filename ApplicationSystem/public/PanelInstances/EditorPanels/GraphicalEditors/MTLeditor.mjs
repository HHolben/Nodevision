// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MTLeditor.mjs
// Graphical editor for Wavefront MTL material library files.
import { updateToolbarState } from '/panels/createToolbar.mjs';
import { setWordCount } from '/StatusBar.mjs';
import { createMaterial, escapeHTML, parseMtl, serializeMtl, summarizeMtl, uniqueMaterialName } from '/PanelInstances/ViewPanels/FileViewers/MTL/mtlFormat.mjs';
import { ensureNodevisionState, fetchArrayBuffer, resetEditorHooks } from './FamilyEditorCommon.mjs';
import { createFamilyTextSession } from './FamilyTextSession.mjs';
import { createMTLView } from './MTLView.mjs';
import { editorCss } from './MTLStyle.mjs';

export async function renderEditor(filePath, container) {
  const sourcePath = String(filePath || '').trim().replace(/[?#].*$/, '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/^Notebook\/+/, '');
  const state = { filePath:sourcePath, document:parseMtl(''), rawText:'', rawDirty:false, selectedIndex:0, dirty:false };
  resetEditorHooks(); ensureNodevisionState('MTLEditing');
  container.innerHTML = '';
  const root = document.createElement('section'); root.className = 'nv-mtl-editor'; root.innerHTML = editorCss(); root.inert = true; container.appendChild(root);
  const toolbar = document.createElement('header'); toolbar.className = 'nv-mtl-editor-toolbar';
  toolbar.innerHTML = `<div class="nv-mtl-editor-title"><h2>${escapeHTML(baseName(sourcePath))}</h2><p data-mtl-status>Loading...</p></div>
    <div class="nv-mtl-editor-actions"><button type="button" data-action="add" title="Add material">+</button><button type="button" data-action="apply-raw">Apply Raw</button><button type="button" data-action="save">Save</button></div>`;
  const body = document.createElement('div'); body.className = 'nv-mtl-editor-body';
  body.innerHTML = '<nav class="nv-mtl-material-list" aria-label="MTL materials"></nav><main class="nv-mtl-material-editor"></main><aside class="nv-mtl-raw-pane"><div class="nv-mtl-pane-title">Raw MTL</div><textarea spellcheck="false"></textarea></aside>';
  root.append(toolbar, body);
  const statusEl = toolbar.querySelector('[data-mtl-status]'), listEl = body.querySelector('.nv-mtl-material-list');
  const detailEl = body.querySelector('.nv-mtl-material-editor'), rawEl = body.querySelector('textarea');
  const buffer = document.createElement('textarea'); let session, disposed = false;
  const setStatusText = text => { statusEl.textContent = text; };
  const updateWordCount = () => { if (session?.isActive()) setWordCount(rawEl.value.trim() ? rawEl.value.trim().split(/\s+/).length : 0); };
  const updateStats = () => { const summary = summarizeMtl(state.document); setStatusText(`${summary.materialCount} material${summary.materialCount === 1 ? '' : 's'}, ${summary.textureCount} map${summary.textureCount === 1 ? '' : 's'}`); };
  const markDirty = () => { state.dirty = true; buffer.dispatchEvent(new Event('input')); };
  const currentText = () => state.rawDirty ? rawEl.value : serializeMtl(state.document);
  const syncRawFromDocument = () => { state.rawText = serializeMtl(state.document); state.rawDirty = false; rawEl.value = state.rawText; updateStats(); updateWordCount(); };
  const applyRaw = () => {
    state.rawText = rawEl.value; state.document = parseMtl(state.rawText); state.rawDirty = false;
    if (state.selectedIndex >= state.document.materials.length) state.selectedIndex = Math.max(0, state.document.materials.length - 1);
    view.renderMaterialList(); view.renderMaterialEditor(); updateStats();
  };
  const view = createMTLView({ state, listEl, detailEl, applyRaw, syncRawFromDocument, markDirty, isActive:() => Boolean(session?.isActive()) });
  container.__nvActiveEditorCleanup = () => { disposed = true; session?.destroy(); };
  toolbar.querySelector('[data-action="add"]').addEventListener('click', () => {
    if (!session?.isActive()) return;
    if (state.rawDirty) applyRaw();
    state.document.materials.push(createMaterial(uniqueMaterialName(state.document, 'Material'))); state.selectedIndex = state.document.materials.length - 1;
    syncRawFromDocument(); view.renderMaterialList(); view.renderMaterialEditor(); markDirty();
  });
  toolbar.querySelector('[data-action="apply-raw"]').addEventListener('click', () => { if (!session?.isActive()) return; applyRaw(); markDirty(); setStatusText('Raw applied'); });
  toolbar.querySelector('[data-action="save"]').addEventListener('click', () => { session?.save().catch(err => setStatusText(`Save failed: ${err.message || err}`)); });
  rawEl.addEventListener('input', () => { if (!session?.isActive()) return; state.rawDirty = true; markDirty(); setStatusText('Raw edited'); });
  try {
    const bytes = await fetchArrayBuffer(sourcePath); if (disposed) return;
    const text = new TextDecoder().decode(bytes); state.document = parseMtl(text); state.rawText = text;
    state.selectedIndex = state.document.materials.length ? 0 : -1; rawEl.value = text; buffer.value = currentText();
    view.renderMaterialList(); view.renderMaterialEditor(); updateStats();
    session = await createFamilyTextSession({ filePath:sourcePath, host:container, textarea:buffer, bytes, mode:'MTLEditing',
      getLiveContent:currentText, prepareSave:() => { buffer.value = currentText(); },
      onActivate:current => { session = current; updateToolbarState({ selectedFile:sourcePath, activeEditorFilePath:sourcePath }); updateWordCount(); },
      onSaved:({ content, clean }) => {
        state.dirty = !clean;
        if (clean && state.rawDirty) { state.rawText = content; state.document = parseMtl(content); state.rawDirty = false; view.renderMaterialList(); view.renderMaterialEditor(); }
        if (clean) setStatusText(`Saved ${baseName(sourcePath)}`);
      },
    });
    if (disposed) { session.destroy(); return; }
    root.inert = false; if (session.formatError()) setStatusText(session.formatError());
  } catch (err) {
    if (disposed) return;
    detailEl.innerHTML = `<div class="nv-mtl-error">Failed to load MTL: ${escapeHTML(err.message || err)}</div>`; setStatusText('Load failed');
  }
}
function baseName(path = '') { return String(path || '').replace(/\\/g, '/').split('/').pop() || 'material.mtl'; }
