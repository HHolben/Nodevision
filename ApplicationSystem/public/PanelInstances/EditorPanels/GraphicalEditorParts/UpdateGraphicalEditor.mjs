// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditorParts/UpdateGraphicalEditor.mjs
// This module implements update Graphical Editor behavior for the GraphicalEditor feature. Its dependencies and instance state are supplied explicitly so other editor instances remain independent.

import { installUnsupportedResourceDrops } from '/ResourceDrop/EditorResourceDrops.mjs';
import { getGraphicalEditorHost } from "./GetGraphicalEditorHost.mjs";
import { cleanupGraphicalEditorAttention } from "./CleanupGraphicalEditorAttention.mjs";
import { GraphicalEditorModuleState, resolveEditorModule, shouldShowWordCount } from "./LoadModuleMap.mjs";
import { setWordCountVisibility } from "/StatusBar.mjs";
import { updateToolbarState } from "/panels/createToolbar.mjs";
import { cleanupEditorHost, registerGraphicalEditorLiveProvider } from "./ReadGraphicalLiveContent.mjs";
import { getSnapshot as getEditorAttentionSnapshot, setBusyOperation, setEditorContext } from "../../../EditorAttentionState.mjs";

// Update Graphical Editor operations.
export async function updateGraphicalEditor(filePath, {
  force = false,
  host = null,
  selectFile = true,
  allowDirtyHtmlReplacement = false
} = {}) {
  const editorDiv = getGraphicalEditorHost(host);
  if (!editorDiv) {
    console.error("Graphical editor element not found.");
    return;
  }
  const replacing = !filePath || force || filePath !== editorDiv.dataset.nvGraphicalEditorPath || !editorDiv.childElementCount;
  const html = editorDiv.__nvHtmlEditorContext;
  const wav = editorDiv.querySelector?.('[data-nv-wav-editor]')?.__nvWavApi;
  const iot = /(?:\.ino|\.nodevision\.iot\.cpp)$/i.test(editorDiv.dataset.nvGraphicalEditorPath || '') ? editorDiv.__nvFamilyTextContext : null;
  if (replacing && iot?.isSaving()) throw new Error('Wait for the IoT document save to finish before replacing it.');
  if (replacing && iot?.isDirty() && !(iot.ownerCount?.() > 1) && !allowDirtyHtmlReplacement) throw new Error('Save or explicitly discard the IoT document before replacing it.');
  if (replacing && wav?.isSaving()) throw new Error('Wait for the WAV save to finish before replacing the document.');
  if (replacing && wav?.isDirty() && !allowDirtyHtmlReplacement) throw new Error('Save or explicitly discard the WAV recording before replacing the document.');
  if (replacing && html?.ownsRevisionSave) {
    if (html.isSaving) throw new Error('Wait for the HTML save to finish before replacing the document.');
    if (html.isDirty && !allowDirtyHtmlReplacement) throw new Error('Save or explicitly discard the HTML changes before replacing the document.');
  }
  if (!filePath) {
    cleanupGraphicalEditorAttention(GraphicalEditorModuleState.lastEditedPath || window.currentActiveFilePath || null);
    setWordCountVisibility(false);
    window.NodevisionState = window.NodevisionState || {};
    window.NodevisionState.activePanelType = "GraphicalEditor";
    window.NodevisionState.currentMode = "GraphicalEditing";
    window.NodevisionState.activeActionHandler = null;
    window.NodevisionState.selectedFile = null;
    window.NodevisionState.activeEditorFilePath = null;
    updateToolbarState({
      currentMode: "GraphicalEditing",
      activeActionHandler: null
    });
    window.currentActiveFilePath = null;
    window.filePath = null;
    const {
      renderEditor
    } = await import("/PanelInstances/EditorPanels/GraphicalEditors/EditorFallback.mjs");
    cleanupEditorHost(editorDiv);
    editorDiv.innerHTML = "";
    renderEditor("(no file selected)", editorDiv);
    return;
  }
  if (!force && filePath === editorDiv.dataset.nvGraphicalEditorPath && editorDiv.childElementCount) {
    console.log("🔁 Editor already active for:", filePath);
    return;
  }
  GraphicalEditorModuleState.lastEditedPath = filePath;
  cleanupEditorHost(editorDiv);
  editorDiv.dataset.currentFilePath = filePath;
  editorDiv.dataset.nvGraphicalEditorPath = filePath;
  editorDiv.closest(".nv-panel-tab-content")?.setAttribute("data-current-file-path", filePath);
  editorDiv.closest(".panel-cell")?.setAttribute("data-current-file-path", filePath);
  editorDiv.innerHTML = "";

  // Keep global "active file" state aligned with the file shown in the graphical editor.
  window.currentActiveFilePath = filePath;
  window.filePath = filePath;
  if (selectFile) window.selectedFilePath = filePath;
  window.NodevisionState = window.NodevisionState || {};
  window.NodevisionState.activePanelType = "GraphicalEditor";
  window.NodevisionState.currentMode = "GraphicalEditing";
  window.NodevisionState.activeActionHandler = null;
  window.NodevisionState.selectedFile = filePath;
  window.NodevisionState.selectedFileIsDirectory = false;
  window.NodevisionState.activeEditorFilePath = filePath;
  window.NodevisionState.fileIsDirty = false;
  updateToolbarState({
    currentMode: "GraphicalEditing",
    activeActionHandler: null
  }, { rebuildDropdowns: !/\.(mid|midi)$/i.test(filePath) });
  console.log("🧭 Loading graphical editor for:", filePath);
  const loadToken = {};
  GraphicalEditorModuleState.activeLoadToken = loadToken;
  try {
    setBusyOperation({
      id: "editor-loading",
      label: "Loading editor",
      detail: filePath,
      cancellable: false
    });
    const resolution = await resolveEditorModule(filePath);
    if (!editorDiv.isConnected || editorDiv.dataset.nvGraphicalEditorPath !== filePath) return;
    const {
      modulePath,
      family,
      ext
    } = resolution;
    const attentionFamily = (family || ext || "graphical").toLowerCase();
    const isActive = () => !window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(editorDiv);
    if (isActive()) setEditorContext({
      filePath,
      fileFamily: attentionFamily,
      fileFamilyLabel: family || ext?.toUpperCase?.() || "Graphical",
      editorMode: `${ext || attentionFamily}-graphical`,
      editorModeLabel: family ? `${family} Editing` : `${(ext || "Graphical").toUpperCase()} Editing`
    });
    if (isActive()) setWordCountVisibility(shouldShowWordCount({
      family,
      ext
    }));
    const editorFile = modulePath.split("/").pop();
    window.__nodevisionGraphicalEditorLastError = null;
    window.__nodevisionGraphicalEditorLastAttempt = {
      filePath,
      extension: ext,
      editorFile,
      modulePath,
      timestamp: Date.now()
    };
    if (!window.__nvModuleCacheBust) {
      window.__nvModuleCacheBust = Date.now();
    }
    const editorImportPath = `${modulePath}${modulePath.includes("?") ? "&" : "?"}v=${window.__nvModuleCacheBust}`;
    const editor = await import(editorImportPath);
    if (!editorDiv.isConnected || editorDiv.dataset.nvGraphicalEditorPath !== filePath) return;
    if (typeof editor.renderEditor === "function") {
      const cleanup = await editor.renderEditor(filePath, editorDiv, { arduinoView: editorDiv.dataset.nvArduinoView || 'combined' });
      if (!editorDiv.isConnected || editorDiv.dataset.nvGraphicalEditorPath !== filePath) {
        if (typeof cleanup === "function") cleanup();
        else cleanup?.destroy?.();
        return;
      }
      if (typeof cleanup === "function") {
        editorDiv.__nvActiveEditorCleanup = cleanup;
        if (!window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(editorDiv)) GraphicalEditorModuleState.currentGraphicalEditorCleanup = cleanup;
      } else if (cleanup && typeof cleanup.destroy === "function") {
        editorDiv.__nvActiveEditorCleanup = () => cleanup.destroy();
        if (!window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(editorDiv)) GraphicalEditorModuleState.currentGraphicalEditorCleanup = editorDiv.__nvActiveEditorCleanup;
      }
      if (!['html','htm','svg','php'].includes(ext)) editorDiv.__nvResourceDropCleanup = installUnsupportedResourceDrops(editorDiv);
      if (!window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(editorDiv)) registerGraphicalEditorLiveProvider(filePath, editorDiv);
      editorDiv.__nvGraphicalEditorMode = window.NodevisionState?.currentMode || "GraphicalEditing";
      console.log("✅ Editor rendered:", modulePath);
    } else {
      throw new Error("renderEditor() not found");
    }
  } catch (err) {
    if (!editorDiv.isConnected || editorDiv.dataset.nvGraphicalEditorPath !== filePath) return;
    setWordCountVisibility(false);
    console.error("❌ Failed to load editor:", err);
    const attempt = window.__nodevisionGraphicalEditorLastAttempt || {};
    window.__nodevisionGraphicalEditorLastError = {
      ...attempt,
      message: err?.message || String(err),
      stack: err?.stack || null,
      timestamp: Date.now()
    };
    const {
      renderEditor
    } = await import("/PanelInstances/EditorPanels/GraphicalEditors/EditorFallback.mjs");
    cleanupEditorHost(editorDiv);
    renderEditor(filePath, editorDiv, {
      error: window.__nodevisionGraphicalEditorLastError
    });
  } finally {
    if (GraphicalEditorModuleState.activeLoadToken === loadToken) {
      GraphicalEditorModuleState.activeLoadToken = null;
      const busy = getEditorAttentionSnapshot().busyOperation;
      if (busy?.id === "editor-loading" && busy.detail === filePath) setBusyOperation(null);
    }
  }
}
