import {disposeWildlife} from '/MetaWorld/WorldMap/Population.mjs';
import {captureCreatureSession,allowCreatureSwitch} from '/MetaWorld/Creatures/Session.mjs';
import {disposeWorldSensorySignals} from '/MetaWorld/Mobs/SensorySignals.mjs';
// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameView.mjs
// This file defines browser-side Game View logic for the Nodevision UI. It hosts either the legacy GameView engine or the reusable MetaWorld runtime.

import * as THREE from "/lib/three/three.module.js";
import { PointerLockControls } from "/lib/three/PointerLockControls.js";
import { defaultBindings, normalizeKeyName, loadControlScheme } from "./GameViewDependencies/controlBindings.mjs";
import { detectWorldKind, disposeMetaWorldRuntime, loadWorldFromFile } from "./GameViewDependencies/worldLoading.mjs";
import { initScene } from "./GameViewDependencies/initScene.mjs";
import { showWorldStartupError } from "./GameViewDependencies/worldStartupError.mjs";
import { ensureSvgEditingSplit, loadPanelIntoCell } from "/panels/workspace.mjs";
import { clearActiveMetaWorldLayerBridge } from "/MetaWorld/MetaWorldLayerState.mjs";
import { updateToolbarState } from "/panels/createToolbar.mjs";

const META_WORLD_LAYERS_PANEL_ID = "MetaWorldLayersPanel";

async function ensureMetaWorldLayersPanelVisible(panel) {
  const editorCell = panel?.closest?.(".panel-cell");
  if (!editorCell) return;
  const { layersCell } = ensureSvgEditingSplit({
    editorCell,
    layersPanelId: META_WORLD_LAYERS_PANEL_ID,
    layersPanelClass: "InfoPanel",
    editorFlex: "0 0 74%",
    layersFlex: "0 0 26%",
  }) || {};
  if (!layersCell) return;

  window.activeCell = layersCell;
  layersCell.dataset.id = META_WORLD_LAYERS_PANEL_ID;
  layersCell.dataset.panelClass = "InfoPanel";
  await loadPanelIntoCell(META_WORLD_LAYERS_PANEL_ID, {
    id: META_WORLD_LAYERS_PANEL_ID,
    displayName: "MetaWorld Layers",
  });

  window.activeCell = editorCell;
  window.highlightActiveCell?.(editorCell);
}

function cleanupLegacyGameView(panel, state = {}) {
  if(window.VRWorldContext?.panel===panel){captureCreatureSession(window.VRWorldContext);window.VRWorldContext.creaturePreview?.dispose();window.VRWorldContext.anatomyEditor?.dispose();window.VRWorldContext.behaviorEditor?.dispose();window.VRWorldContext.worldMapEditor?.dispose();disposeWildlife(window.VRWorldContext);}
  try { if (window.VRWorldContext?.panel === panel) state.beforeWorldDispose?.(window.VRWorldContext); }
  catch (error) { console.warn("World draft capture failed during cleanup:", error); }
  if(window.VRWorldContext?.panel===panel){window.VRWorldContext.cancelConstructionCapture?.();window.VRWorldContext.captureCommandAbort?.abort();window.VRWorldContext.stopSessionVoxelTools?.();window.VRWorldContext.sessionVoxels?.detach();}
  panel._vrPause?.dispose();
  panel._vrPause = null;
  if (typeof panel._vrDisposeInputHandlers === "function") {
    panel._vrDisposeInputHandlers();
    panel._vrDisposeInputHandlers = null;
  }
  if (typeof panel._vrStopRenderLoop === "function") {
    panel._vrStopRenderLoop();
    panel._vrStopRenderLoop = null;
    console.log("Legacy render loop stopped");
  }
  if (panel._vrResizeObserver) {
    panel._vrResizeObserver.disconnect();
    panel._vrResizeObserver = null;
  }
  if (panel._vrControls?.unlock) panel._vrControls.unlock();
  if (panel._vrControls?.disconnect) panel._vrControls.disconnect();
  if (panel._vrControls?.dispose) panel._vrControls.dispose();
  panel._vrControls = null;
  if (panel._vrCanvas && panel._vrCanvasClickHandler) {
    panel._vrCanvas.removeEventListener("click", panel._vrCanvasClickHandler);
    panel._vrCanvasClickHandler = null;
  }
  if (panel._vrCanvas && panel._vrCanvasContextMenuHandler) {
    panel._vrCanvas.removeEventListener("contextmenu", panel._vrCanvasContextMenuHandler);
    panel._vrCanvasContextMenuHandler = null;
  }
  panel._vrCanvas = null;
  if (panel._vrRenderer?.setAnimationLoop) panel._vrRenderer.setAnimationLoop(null);
  if (panel._vrRenderer?.forceContextLoss) panel._vrRenderer.forceContextLoss();
  if (panel._vrRenderer?.domElement?.parentNode) {
    panel._vrRenderer.domElement.parentNode.removeChild(panel._vrRenderer.domElement);
  }
  if (panel._vrRenderer?.dispose) panel._vrRenderer.dispose();
  panel._vrRenderer = null;
  if (panel._vrViewController?.followCamera?.parent) {
    panel._vrViewController.followCamera.parent.remove(panel._vrViewController.followCamera);
  }
  if (panel._vrViewController?.dispose) panel._vrViewController.dispose();
  panel._vrViewController = null;
  panel._vrFlashlightTool?.dispose();
  panel._vrFlashlightTool = null;
  panel._vrHangGliderTool?.dispose();
  panel._vrHangGliderTool = null;
  if (panel._vrInventory?.dispose) panel._vrInventory.dispose();
  panel._vrInventory = null;
  if (panel._vrEmbeddedResourceEditor?.dispose) panel._vrEmbeddedResourceEditor.dispose();
  panel._vrEmbeddedResourceEditor = null;
  if (panel._vrObjectInspector?.dispose) panel._vrObjectInspector.dispose();
  panel._vrObjectInspector = null;
  if (panel._vrWorldPropertiesPanel?.dispose) panel._vrWorldPropertiesPanel.dispose();
  panel._vrWorldPropertiesPanel = null;
  if (panel._vrFunctionPlotterPanel?.dispose) panel._vrFunctionPlotterPanel.dispose();
  panel._vrFunctionPlotterPanel = null;
  if (panel._vrTerrainToolController?.dispose) panel._vrTerrainToolController.dispose();
  panel._vrTerrainToolController = null;
  if (panel._vrEquationObjectsPanel?.dispose) panel._vrEquationObjectsPanel.dispose();
  panel._vrEquationObjectsPanel = null;
  if (panel._vrEquationColliderController?.dispose) panel._vrEquationColliderController.dispose();
  panel._vrReleaseActiveTool?.();
  panel._vrReleaseActiveTool = null;
  panel._vrEquationColliderController = null;
  panel._vrTemporalManipulatorPanel?.dispose();
  panel._vrTemporalManipulatorPanel = null;
  panel._vrTemporalController?.dispose?.();
  panel._vrTemporalController = null;
  if (panel._vrTextWorldConsole?.dispose) panel._vrTextWorldConsole.dispose();
  panel._vrTextWorldConsole = null;
  if (panel._vrConsolePanels?.dispose) panel._vrConsolePanels.dispose();
  panel._vrConsolePanels = null;
  if (panel._vrMetaWorldMultiplayerClient?.dispose) panel._vrMetaWorldMultiplayerClient.dispose();
  panel._vrMetaWorldMultiplayerClient = null;
  if (window.VRWorldContext?.panel === panel && Array.isArray(window.VRWorldContext.objects)) {
    disposeWorldSensorySignals(window.VRWorldContext);
    window.VRWorldContext.cancelPathDrawing?.();
    window.VRWorldContext.objects.forEach((object) => {
      try {
        object?.userData?.mobRuntime?.dispose();
        object?.userData?.constructionRuntime?.dispose();
        object?.userData?.pathRuntime?.dispose();
        object?.userData?.proceduralVoxelRuntime?.dispose();
        object?.userData?.soundRuntime?.audio?.pause?.();
        if (object?.userData?.soundRuntime?.audio) object.userData.soundRuntime.audio.src = "";
        if (object?.userData) delete object.userData.soundRuntime;
        const materials = Array.isArray(object?.material) ? object.material : [object?.material];
        materials.forEach((material) => {
          if (!material?.userData?.nvGeneratedIframeMaterial) return;
          material.map?.dispose?.();
          material.dispose?.();
        });
        object?.userData?.iframeOverlay?.element?.remove?.();
        if (object?.userData) delete object.userData.iframeOverlay;
        if (object?.userData) delete object.userData.refreshIframeObjectMaterial;
      } catch (err) {
        console.warn("Virtual world object cleanup failed:", err);
      }
    });
  }
  panel._vrIframeObjectOverlayLayer?.remove?.();
  panel._vrIframeObjectOverlayLayer = null;
  if (panel._vrSaveVirtualWorldFile && window.saveVirtualWorldFile === panel._vrSaveVirtualWorldFile) {
    window.saveVirtualWorldFile = null;
  }
  panel._vrSaveVirtualWorldFile = null;
  if (window.VRWorldContext?.panel === panel) {
    window.VRWorldContext = null;
  }
  clearActiveMetaWorldLayerBridge();
  state.legacyInitialized = false;
}

function cleanupMetaWorld(panel, state = {}) {
  const runtime = state.metaWorldRuntime || panel._metaWorldRuntime || null;
  if (runtime) disposeMetaWorldRuntime(runtime);
  state.metaWorldRuntime = null;
  panel._metaWorldRuntime = null;
  panel.classList.remove("gameview-metaworld-active");
}

function createLegacyCanvas(panel) {
  const canvas = document.createElement("canvas");
  canvas.id = "three-canvas";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  panel.appendChild(canvas);
  return canvas;
}

export async function setupPanel(panel, instanceVars = {}) {
  console.log("GameView.mjs loaded");

  if (typeof window.__nodevisionGameViewCleanup === "function") {
    try {
      window.__nodevisionGameViewCleanup();
    } catch (err) {
      console.warn("Previous GameView global cleanup failed:", err);
    }
  }

  if (typeof panel.cleanup === "function") {
    try {
      panel.cleanup();
    } catch (err) {
      console.warn("GameView cleanup failed before setup:", err);
    }
  }

  panel.innerHTML = "";
  panel.style.position = "relative";
  panel.style.overflow = "hidden";

  const state = {
    pendingWorldPath: null,
    controlBindings: null,
    currentWorldPath: null,
    currentWorldDefinition: null,
    legacyInitialized: false,
    metaWorldRuntime: null,
    mode: null,
    loadToken: 0,
    disposed: false,
    viewPermissions: instanceVars.viewPermissions,
    beforeWorldDispose: instanceVars.beforeWorldDispose,
    onWorldSaved: instanceVars.onWorldSaved,
    useLiveWorldHtml: Boolean(instanceVars.resolveWorldDefinition),
  };

  const getBindings = () => state.controlBindings || defaultBindings;

  const ensureLegacyEngine = async () => {
    if (state.legacyInitialized && window.VRWorldContext?.panel === panel) return;
    cleanupMetaWorld(panel, state);
    cleanupLegacyGameView(panel, state);
    panel.innerHTML = "";
    const canvas = createLegacyCanvas(panel);
    initScene({
      THREE,
      PointerLockControls,
      panel,
      canvas,
      state,
      loadWorldFromFile,
      getBindings,
      normalizeKeyName,
    });
    state.legacyInitialized = true;
    void loadControlScheme(state);
  };

  const loadSelectedWorld = async (filePath) => {
    if (state.disposed) return false;
    const token = ++state.loadToken;
    if (!filePath) {
      console.warn("GameView: no file selected. Select a world HTML under /Notebook.");
      return false;
    }
    if(!allowCreatureSwitch(window.VRWorldContext,filePath))return false;
    state.currentWorldPath = filePath;
    try {
      const detected = await detectWorldKind(filePath);
      if (token !== state.loadToken) return false;
      if (detected.kind === "unknown") {
        console.warn("GameView: world kind detection failed; falling back to legacy world loading.", detected.reason || detected.error || "unknown error");
      }
      state.mode = detected.kind === "metaworld" ? "metaworld" : "legacy";
      await ensureLegacyEngine();
      if (token !== state.loadToken) return false;
      const worldDefinition = await instanceVars.resolveWorldDefinition?.(filePath);
      if (state.disposed || token !== state.loadToken) return false;
      await loadWorldFromFile(filePath, state, THREE, { worldDefinition, throwOnError: true });
      if (token === state.loadToken && (!window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(panel)) && window.VRWorldContext?.panel === panel) {
        updateToolbarState({}, { rebuildDropdowns: true });
      }
      return token === state.loadToken;
    } catch (error) {
      if (token !== state.loadToken) return false;
      console.error("Virtual World startup failed:", error);
      cleanupMetaWorld(panel, state);
      cleanupLegacyGameView(panel, state);
      showWorldStartupError(panel, error, () => openWorld(filePath));
      return false;
    }
  };

  const showLayersIfEditing = async () => {
    if (state.disposed || !state.legacyInitialized) return;
    if (window.NodevisionState?.currentMode !== "Virtual World Editing") return;
    await ensureMetaWorldLayersPanelVisible(panel);
  };

  const openWorld = (filePath) => {
    panel.worldReady = loadSelectedWorld(filePath)
      .then(async (loaded) => { if (loaded) await showLayersIfEditing(); return loaded; })
      .catch((error) => console.error("Virtual World panel update failed:", error));
  };

  const listener = (e) => {
    openWorld(e.detail?.filePath);
  };

  const editingModeListener = () => {
    void showLayersIfEditing().catch((error) => console.error("Virtual World Layers failed:", error));
  };

  document.addEventListener("fileSelected", listener);
  window.addEventListener("nodevision:metaworld-editing-enabled", editingModeListener);

  panel.cleanup = () => {
    if (state.disposed) return;
    state.disposed = true;
    document.removeEventListener("fileSelected", listener);
    window.removeEventListener("nodevision:metaworld-editing-enabled", editingModeListener);
    state.loadToken += 1;
    cleanupMetaWorld(panel, state);
    cleanupLegacyGameView(panel, state);
    if (window.__nodevisionGameViewCleanup === panel.cleanup) {
      window.__nodevisionGameViewCleanup = null;
    }
  };

  window.__nodevisionGameViewCleanup = panel.cleanup;

  const initialPath = instanceVars.filePath || window.selectedFilePath;
  openWorld(initialPath);
}
