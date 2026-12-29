// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditorParts/GetGraphicalEditorHost.mjs
// This module implements get Graphical Editor Host behavior for the GraphicalEditor feature. Its dependencies and instance state are supplied explicitly so other editor instances remain independent.

import { measureMidiActivation } from "/panels/midiActivationProfile.mjs";
import { claimGraphicalEditorHost, activeGraphicalEditorHost, cleanupEditorHost, registerGraphicalEditorLiveProvider } from "./ReadGraphicalLiveContent.mjs";
import { GraphicalEditorModuleState } from "./LoadModuleMap.mjs";
import { updateToolbarState } from "/panels/createToolbar.mjs";
import { updateGraphicalEditor } from "./UpdateGraphicalEditor.mjs";
import { cleanupGraphicalEditorAttention } from "./CleanupGraphicalEditorAttention.mjs";

// Get Graphical Editor Host operations.
export function getGraphicalEditorHost(host = null) {
  const explicit = host?.matches?.("[data-nv-graphical-editor-root=\"true\"], #graphical-editor") ? host : host?.querySelector?.("[data-nv-graphical-editor-root=\"true\"], #graphical-editor");
  if (explicit) return claimGraphicalEditorHost(explicit);
  const activeHost = activeGraphicalEditorHost();
  if (activeHost) return claimGraphicalEditorHost(activeHost);
  if (GraphicalEditorModuleState.graphicalEditorHostRef && document.body.contains(GraphicalEditorModuleState.graphicalEditorHostRef) && (!window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(GraphicalEditorModuleState.graphicalEditorHostRef))) {
    return claimGraphicalEditorHost(GraphicalEditorModuleState.graphicalEditorHostRef);
  }
  const byId = document.getElementById("graphical-editor");
  if (byId && (!window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(byId))) return claimGraphicalEditorHost(byId);
  return null;
}

function activateGraphicalEditorHostImpl(host, { fromTabContext = false } = {}) {
  if (host && window.__nvPanelTabContentIsActive && !window.__nvPanelTabContentIsActive(host)) return false;
  const editorDiv = getGraphicalEditorHost(host);
  if (!editorDiv) return false;
  const filePath = editorDiv.dataset.nvGraphicalEditorPath || editorDiv.dataset.currentFilePath || editorDiv.closest(".nv-panel-tab-content")?.dataset?.currentFilePath || GraphicalEditorModuleState.lastEditedPath || "";
  const owningCell = editorDiv.closest?.(".panel-cell") || null;
  if (editorDiv.__nvHtmlEditorContext && editorDiv.__nvHtmlEditorContext === window.__nvActiveHtmlEditorContext && window.activeCell === owningCell && window.activePanel === 'GraphicalEditor') return true;
  if (editorDiv.__nvMidiEditorContext?.isActive?.() && window.NodevisionState?.currentMode === "MIDIediting" && window.currentActiveFilePath === filePath && window.NodevisionState?.activeEditorFilePath === filePath && window.NodevisionState?.selectedFile === filePath && (!owningCell || (window.activeCell === owningCell && window.activePanel === "GraphicalEditor"))) {
    window.NodevisionState.activePanelType = "GraphicalEditor";
    return true;
  }
  if (owningCell) {
    window.activeCell = owningCell;
    window.activePanel = "GraphicalEditor";
    window.activePanelClass = "EditorPanel";
    owningCell.dataset.id = "GraphicalEditor";
    owningCell.dataset.panelId = "GraphicalEditor";
    owningCell.dataset.panelClass = "EditorPanel";
  }
  window.NodevisionState = window.NodevisionState || {};
  window.NodevisionState.activePanelType = "GraphicalEditor";
  const midiContext = editorDiv.__nvMidiEditorContext;
  if (filePath) {
    if (owningCell) owningCell.dataset.currentFilePath = filePath;
    window.currentActiveFilePath = filePath;
    window.filePath = filePath;
  }
  const midiActivated = midiContext?.activate?.({
    selectedFile: filePath || null,
    selectedFileIsDirectory: false,
    activeEditorFilePath: filePath || null,
  });
  if (!midiActivated) {
    window.NodevisionState.currentMode = "GraphicalEditing";
    window.NodevisionState.activeActionHandler = null;
    if (filePath) {
      window.NodevisionState.selectedFile = filePath;
      window.NodevisionState.selectedFileIsDirectory = false;
      window.NodevisionState.activeEditorFilePath = filePath;
    }
    updateToolbarState({
      currentMode: "GraphicalEditing",
      selectedFile: filePath || null,
      activeEditorFilePath: filePath || null,
      activeActionHandler: null
    }, { rebuildDropdowns: !/\.wav$/i.test(filePath) });
  }
  editorDiv.querySelector('[data-nv-map-editor]')?.__nvMapApi?.activate();
  const wavApi = editorDiv.querySelector('[data-nv-wav-editor]')?.__nvWavApi;
  wavApi?.activate();
  const familyTextActivated = editorDiv.__nvFamilyTextContext?.activate();
  editorDiv.__nvFamilyBinaryContext?.activate();
  editorDiv.__nvMeshEditorContext?.activate?.();
  if (!editorDiv.__nvMeshEditorContext?.properties && window.MeshPropertiesContext) {
    window.MeshPropertiesContext = null;
    window.dispatchEvent(new Event('nv-mesh-properties-context-changed'));
  }
  const pdfActivated = editorDiv.__nvPdfWorkspace?.activate();
  const svgContext = editorDiv.__nvSvgEditorContext || owningCell?.__nvSvgEditorContext || null;
  if (wavApi || midiActivated || pdfActivated || (familyTextActivated && editorDiv.__nvScadEditorContext)) {
    // The owning editor already restored its own controls.
  } else if (svgContext?.kind === "svg" && typeof svgContext.activate === "function" && svgContext.activate()) {
    // SVG files need their precise toolbar mode; the generic GraphicalEditing mode hides SVG Draw/Insert items.
  } else {
    const htmlContext = editorDiv.__nvHtmlEditorContext || owningCell?.__nvHtmlEditorContext || null;
    if (htmlContext?.kind === "html" && typeof htmlContext.activate === "function") {
      htmlContext.activate();
    }
  }
  if (!fromTabContext) window.highlightActiveCell?.(owningCell);
  if (owningCell && !fromTabContext) {
    window.dispatchEvent(new CustomEvent("activePanelChanged", {
      detail: {
        panel: "GraphicalEditor",
        cell: owningCell,
        panelClass: "EditorPanel"
      }
    }));
  }
  return true;
}

export function activateGraphicalEditorHost(host, options) { return measureMidiActivation("editor:activateHost", () => activateGraphicalEditorHostImpl(host, options)); }

export function enableGraphicalEditorActivation(editorDiv) {
  if (!editorDiv || editorDiv.dataset.nvGraphicalEditorActivationBound === "true") return;
  editorDiv.dataset.nvGraphicalEditorActivationBound = "true";
  const activate = () => {
    if (window.__nvPanelTabContentIsActive && !window.__nvPanelTabContentIsActive(editorDiv)) return;
    activateGraphicalEditorHost(editorDiv);
  };
  editorDiv.addEventListener("pointerdown", activate, {
    capture: true
  });
  editorDiv.addEventListener("mousedown", activate, {
    capture: true
  });
  editorDiv.addEventListener("click", activate, {
    capture: true
  });
  editorDiv.addEventListener("focusin", activate, {
    capture: true
  });
}

/* ---------------------------------------------------------
 * Panel setup
 * --------------------------------------------------------- */

export async function setupPanel(cell, instanceVars = {}) {
  const container = document.createElement("div");
  container.className = "nv-graphical-editor-host";
  container.dataset.nvGraphicalEditorRoot = "true";
  if (["arduino-logic", "arduino-web", "arduino-source"].includes(instanceVars.editorMode)) container.dataset.nvArduinoView = instanceVars.editorMode.slice(8);
  if (instanceVars.editorMode === 'arduino-logic' && instanceVars.__nvLayoutRestore && instanceVars.arduinoViewport) {
    container.__nvArduinoRestoredViewport = { ...instanceVars.arduinoViewport, filePath:instanceVars.filePath };
  }
  if (instanceVars.editorMode === 'arduino-source' && instanceVars.__nvLayoutRestore && instanceVars.arduinoSourceView) container.__nvArduinoRestoredSourceView={...instanceVars.arduinoSourceView,filePath:instanceVars.filePath};
  if (instanceVars.editorMode === 'arduino-web' && instanceVars.__nvLayoutRestore && instanceVars.arduinoWebView) container.__nvArduinoRestoredWebView={...instanceVars.arduinoWebView,filePath:instanceVars.filePath};
  container.style.width = "100%";
  container.style.height = "100%";
  container.style.display = "flex";
  container.style.alignItems = "center";
  container.style.justifyContent = "center";
  cell.appendChild(container);
  claimGraphicalEditorHost(container);
  enableGraphicalEditorActivation(container);
  // A tab can be deactivated while its editor is still loading, before the
  // panel loader receives the normal lifecycle hooks from this async function.
  window.NodevisionPanelContentLifecycle?.register?.(cell, {
    deactivate: () => { container.__nvMidiEditorContext?.deactivate?.(); container.__nvHtmlEditorContext?.deactivate?.(); container.querySelector('[data-nv-wav-editor]')?.__nvWavApi?.deactivate(); },
    destroy: () => container.__nvMidiEditorContext?.destroy?.(),
  });

  // An explicitly restored or chosen layout owns its arrangement. Only a fresh
  // Arduino open gets a content-based initial split.
  const initialPath = instanceVars.filePath || window.selectedFilePath;
  let openArduinoPage = false;
  if (!instanceVars.editorMode && !instanceVars.__nvLayoutRestore && /(?:\.ino|\.nodevision\.iot\.cpp)$/i.test(initialPath || '')) {
    try {
      const [{ fetchArrayBuffer }, { hasLegacyArduinoBlocks, recognizeArduinoWebpages }, { readIoTPage }, { recognizeDynamicArduinoPages }, { getOpenArduinoDocumentSource }] = await Promise.all([
        import('../GraphicalEditors/FamilyEditorCommon.mjs'), import('../GraphicalEditors/ArduinoWebResources.mjs'), import('../GraphicalEditors/IoTPageSource.mjs'), import('../GraphicalEditors/ArduinoDynamicWebpage.mjs'), import('../GraphicalEditors/ArduinoDocumentSession.mjs')
      ]);
      const source = await getOpenArduinoDocumentSource(initialPath) ?? new TextDecoder().decode(await fetchArrayBuffer(initialPath));
      const compound = /\.nodevision\.iot\.(?:ino|cpp)$/i.test(initialPath);
      if (!hasLegacyArduinoBlocks(source)) {
        openArduinoPage = recognizeArduinoWebpages(source).resources.length > 0 || readIoTPage(source).present || recognizeDynamicArduinoPages(source).length>0;
        if (openArduinoPage || !compound) {
          container.dataset.nvArduinoView = 'logic';
          const panelCell = cell.closest('.panel-cell');
          const tab = panelCell?.__nvPanelTabs?.tabs?.find(item => item.contentElement === cell);
          if (tab) tab.panelVars.editorMode = 'arduino-logic';
        }
      }
    } catch (error) { console.warn('Arduino default workspace recognition failed:', error); }
  }
  await updateGraphicalEditor(initialPath, {
    force: true,
    host: container
  });
  activateGraphicalEditorHost(container);
  if (!instanceVars.editorMode && !instanceVars.__nvLayoutRestore && container.dataset.nvArduinoView === 'logic' && container.isConnected) {
    const origin = cell.closest('.panel-cell');
    const cells = [...document.querySelectorAll('.panel-cell')];
    const managerCell = cells.find(panel => panel.__nvPanelTabs?.tabs?.some(tab => (tab.panelType || tab.panelId || tab.id) === 'FileManager') || panel.dataset.id === 'FileManager' || panel.dataset.panelId === 'FileManager');
    // The menu may have opened the editor as a tab in the File Manager's
    // cell. Move that existing tab instead of hiding it or duplicating it.
    if (!managerCell || managerCell === origin) try {
      const { ensureAdjacentPanelCell } = await import('/panels/workspaceParts/workspaceAdjacentPanel.mjs');
      const { loadPanelIntoCell } = await import('/panels/workspace.mjs');
      const split = ensureAdjacentPanelCell({ originCell:origin, panelId:'FileManager', panelClass:'InfoPanel', edge:'left', splitPercent:18, reuseExistingPanel:false, reuseAdjacentSibling:false });
      if (split?.cell) {
        const managerTab = origin.__nvPanelTabs?.tabs?.find(tab => (tab.panelType || tab.panelId || tab.id) === 'FileManager');
        if (managerTab) { const { movePanelTab } = await import('/panels/panelTabs.mjs'); movePanelTab(origin, managerTab.tabId, split.cell); }
        else { window.activeCell=split.cell; await loadPanelIntoCell('FileManager', { panelClass:'InfoPanel' }); }
        activateGraphicalEditorHost(container);
      }
    } catch (error) { console.error('Unable to open the Arduino file manager:', error); }
  }
  const existingArduinoPage = [...document.querySelectorAll('[data-nv-arduino-view="web"]')].some(host => host !== container && host.dataset.nvGraphicalEditorPath === initialPath);
  if (openArduinoPage && container.isConnected && !existingArduinoPage) {
    try {
      const { ensureAdjacentPanelCell } = await import('/panels/workspaceParts/workspaceAdjacentPanel.mjs');
      const { loadPanelIntoCell } = await import('/panels/workspace.mjs');
      const split = ensureAdjacentPanelCell({ originCell:cell.closest('.panel-cell'), panelId:'GraphicalEditor', panelClass:'EditorPanel', edge:'right', splitPercent:51.22, reuseExistingPanel:false, reuseAdjacentSibling:false });
      if (split?.cell) {
        window.activeCell = split.cell;
        await loadPanelIntoCell('GraphicalEditor', { panelClass:'EditorPanel', filePath:initialPath, editorMode:'arduino-web' });
        activateGraphicalEditorHost(container);
      }
    } catch (error) { console.error('Unable to open the Arduino webpage panel:', error); }
  }
  const destroy = () => {
    cleanupEditorHost(container);
    cleanupGraphicalEditorAttention(container.dataset.currentFilePath || GraphicalEditorModuleState.lastEditedPath || window.currentActiveFilePath || null);
  };
  return {
    activate: () => {
      activateGraphicalEditorHost(container);
      if (!container.__nvGraphicalLiveCleanup && container.dataset.currentFilePath) {
        registerGraphicalEditorLiveProvider(container.dataset.currentFilePath, container);
      }
    },
    deactivate: () => {
      container.__nvMidiEditorContext?.deactivate?.();
      container.__nvHtmlEditorContext?.deactivate?.();
      container.querySelector('[data-nv-wav-editor]')?.__nvWavApi?.deactivate();
      // A retained HTML tab still owns an unsaved buffer that neighboring viewers may read.
      if (container.__nvHtmlEditorContext) return;
      const cleanup = container.__nvGraphicalLiveCleanup;
      if (typeof cleanup === "function") cleanup();
    },
    destroy
  };
}
