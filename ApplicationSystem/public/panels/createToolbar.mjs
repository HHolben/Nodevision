// Nodevision/ApplicationSystem/public/panels/createToolbar.mjs
// This module composes Nodevision's global toolbar, cached configuration, and context-sensitive dropdowns. It delegates button construction, commands, widget lifecycle, and presentation to focused toolbar modules.
import { createToolbarDropdowns } from "./toolbarDropdowns.mjs";
import { createToolbarDropdownCache } from "./toolbarDropdownCache.mjs";
import { ensureToolbarSessionIdentity, prepareMainToolbarItems } from "./toolbarMainItems.mjs";
import { cleanupMainToolbarWidgets } from "./toolbarWidgets.mjs";
import { installToolbarPanelContext } from "./toolbarPanelContext.mjs";
import { createToolbarBuilders } from "./toolbarBuilders.mjs";
import { createSubToolbar } from "./toolbarSubToolbar.mjs";
import { installToolbarEvents } from "./toolbarEvents.mjs";
import { measureMidiActivation } from "./midiActivationProfile.mjs";
import {sessionActionAvailable} from "../Sessions/SessionActionAvailability.mjs";

import '/panels/panelControls.mjs';
import { runToolbarItemCallback } from "./toolbarCommands.mjs";
import { setStatus } from "./../StatusBar.mjs";
import { subscribe as subscribeEditorAttention } from "../EditorAttentionState.mjs";
import { recordToolbarLineProbe, playToolbarHighlightSound, updateGlobalToolbarHeightVar, ensureGlobalToolbarHeightObserver } from "./toolbarFeedback.mjs";
import { getToolbarItemState } from "./toolbarItemState.mjs";
import { ensureToolbarRegionCollapseControl } from "./toolbarRegionCollapse.mjs";



let currentSubToolbarHeading = null;
let toolbarAttentionUnsubscribe = null;
let subToolbarContainer = null;
const NAVIGATOR_SUBTOOLBAR_PANEL_BY_HEADING = Object.freeze({
  "File Manager": "FileManager",
  "Graph Manager": "GraphManager",
});
const toolbarDataCache = {}; // Preloaded JSON
const prebuiltDropdowns = {}; // Store prebuilt dropdown divs
installToolbarEvents({ toolbarDataCache, updateToolbarState, showSubToolbar, clearStaleNavigatorSubToolbar });

function hideCurrentSubToolbar() {
  if (subToolbarContainer) {
    subToolbarContainer.style.display = "none";
    cleanupMainToolbarWidgets(subToolbarContainer);
    subToolbarContainer.innerHTML = "";
  }
  currentSubToolbarHeading = null;
}

function clearStaleNavigatorSubToolbar(state = window.NodevisionState || {}) {
  const expectedPanel = NAVIGATOR_SUBTOOLBAR_PANEL_BY_HEADING[currentSubToolbarHeading];
  if (!expectedPanel) return;

  const activePanelType = String(state.activePanelType || "");
  const activePanel = String(window.activePanel || "");
  if (activePanelType === expectedPanel || activePanel === expectedPanel) return;

  hideCurrentSubToolbar();
}

installToolbarPanelContext(showSubToolbar);

// === Helper: Check toolbar item conditions ===



function toolbarChildrenForHeading(heading) {
  const normalized = String(heading || "").trim();
  if (!normalized) return [];
  const matches = [];
  for (const key in toolbarDataCache) {
    const set = toolbarDataCache[key];
    if (!Array.isArray(set)) continue;
    matches.push(...set.filter((item) => item.parentHeading === normalized));
  }
  return matches;
}

const { clearToolbarDropdownCloseTimer, closeToolbarDropdown, scheduleToolbarDropdownClose, hideUnrelatedDropdowns,
  bindToolbarDropdownPanel, toolbarDropdownForAnchor, showToolbarDropdown } = createToolbarDropdowns({
  prebuiltDropdowns, isDirty: heading => dropdownCache.isDirty(heading),
  invalidateHeading: heading => dropdownCache.invalidateHeading(heading), rebuildPrebuiltDropdowns,
});

const dropdownCache = createToolbarDropdownCache({ toolbarDataCache, prebuiltDropdowns,
  build: item => buildDropdownFromItem(item), clearTimer: dropdown => clearToolbarDropdownCloseTimer(dropdown) });
function rebuildPrebuiltDropdowns(heading) { dropdownCache.rebuild(heading); }
function invalidatePrebuiltDropdowns() { dropdownCache.invalidate(); }

/**
 * Creates the global toolbar, loading toolbars from JSON files.
 * Each toolbar item may have a "mode" property specifying when it appears.
 * @param {string} toolbarSelector
 * @param {string} currentMode - optional mode filter ("code", "graphical", etc.)
 */
window.updateGlobalToolbarHeightVar = updateGlobalToolbarHeightVar;

export async function createToolbar(toolbarSelector = "#global-toolbar", currentMode = "default") {
  const toolbar = document.querySelector(toolbarSelector);
  subToolbarContainer = document.querySelector("#sub-toolbar");

  if (!toolbar) return console.error("Toolbar container not found!");
  cleanupMainToolbarWidgets(toolbar);
  toolbar.innerHTML = "";
  if (subToolbarContainer) subToolbarContainer.innerHTML = "";

  // ✅ Preload toolbar JSON files
  const jsonFiles = [
    "/ToolbarJSONfiles/defaultToolbar.json",
    "/ToolbarJSONfiles/fileToolbar.json",
    "/ToolbarJSONfiles/editToolbar.json",
    "/ToolbarJSONfiles/stylesToolbar.json",
    "/ToolbarJSONfiles/insertToolbar.json",
    "/ToolbarJSONfiles/settingsToolbar.json",
    "/ToolbarJSONfiles/viewToolbar.json",
    "/ToolbarJSONfiles/terminalToolbar.json",
    "/ToolbarJSONfiles/searchToolbar.json",
    "/ToolbarJSONfiles/userToolbar.json",
    "/ToolbarJSONfiles/drawToolbar.json",

  ];

  await Promise.all(jsonFiles.map(async (file) => {
    try {
      const res = await fetch(file);
      if (res.ok) toolbarDataCache[file.split("/").pop()] = await res.json();
    } catch (err) {
      console.warn("Failed to preload toolbar JSON:", file, err);
    }
  }));

  // Menu content is built for the current context when its heading is opened.
  invalidatePrebuiltDropdowns();
  await ensureToolbarSessionIdentity();

  // Prefer current Nodevision mode over the default argument when available.
  const effectiveMode =
    currentMode === "default" && window.NodevisionState?.currentMode
      ? window.NodevisionState.currentMode
      : currentMode;

  // Apply declarative toolbar visibility before building.
  const defaultToolbar = toolbarDataCache["defaultToolbar.json"] || [];
  const state = { ...(window.NodevisionState || {}), currentMode: effectiveMode };
  const filteredToolbar = defaultToolbar.filter(item => getToolbarItemState(item, state).visible);

  // Build main toolbar from filtered items
  buildToolbar(toolbar, prepareMainToolbarItems(filteredToolbar));
  ensureGlobalToolbarHeightObserver();
  ensureToolbarRegionCollapseControl();
  if (!toolbarAttentionUnsubscribe) {
    const onToolbarAttentionChange = () => {
      recordToolbarLineProbe("toolbar:attention-listener:start", { currentSubToolbarHeading });
      updateToolbarState({}, { rebuildDropdowns: false });
      recordToolbarLineProbe("toolbar:attention-listener:after-updateToolbarState", { currentSubToolbarHeading });
      if (currentSubToolbarHeading) showSubToolbar(currentSubToolbarHeading, { force: true, toggle: false });
      recordToolbarLineProbe("toolbar:attention-listener:end", { currentSubToolbarHeading });
    };
    onToolbarAttentionChange.__nvAttentionLabel = "global-toolbar-attention";
    toolbarAttentionUnsubscribe = subscribeEditorAttention(onToolbarAttentionChange, { immediate: false });
  }

  setStatus("Toolbar ready", `Mode: ${effectiveMode}`);

  console.log(`🧭 Toolbar built for mode: ${effectiveMode}`);
}


// === Build toolbar buttons (main or sub-toolbar) ===
const { buildToolbar, buildDropdownFromItem } = createToolbarBuilders({
  toolbarDataCache, prebuiltDropdowns, toolbarChildrenForHeading, playToolbarHighlightSound,
  toolbarDropdownForAnchor, showToolbarDropdown, scheduleToolbarDropdownClose, hideUnrelatedDropdowns,
  runToolbarItemCallback, hasSubToolbarContainer: () => Boolean(subToolbarContainer), showSubToolbar,
});

const subToolbar = createSubToolbar({ toolbarDataCache, getHeading: () => currentSubToolbarHeading,
  setHeading: value => { currentSubToolbarHeading = value; }, getContainer: () => subToolbarContainer,
  playToolbarHighlightSound, runToolbarItemCallback,
});
function showSubToolbar(panelHeading, options = {}) { subToolbar.showSubToolbar(panelHeading, options); }

export function hideToolbarSubToolbar(panelHeading) {
  if (currentSubToolbarHeading === panelHeading) hideCurrentSubToolbar();
}

export function showToolbarSubToolbar(panelHeading, options = {}) {
  showSubToolbar(panelHeading, options);
}

// === Update toolbar state dynamically ===
function updateToolbarStateImpl(newState = {}, options = {}) {
  if(!sessionActionAvailable("toolbar.refresh")) { Object.assign(window.NodevisionState ||= {},newState); return; }
  const { rebuildDropdowns = true } = options || {};
  recordToolbarLineProbe("toolbar:updateToolbarState:start", { rebuildDropdowns });
  console.log("Updating Toolbar state")
  // Merge new state into the global NodevisionState
  Object.assign(window.NodevisionState, newState);
  clearStaleNavigatorSubToolbar(window.NodevisionState);

  // Determine the current mode (fallback to "default")
  const currentMode = window.NodevisionState?.currentMode || "default";
  setStatus("Mode", currentMode);


  const toolbar = document.querySelector("#global-toolbar");
  if (!toolbar) return;

  const defaultToolbar = toolbarDataCache["defaultToolbar.json"] || [];
  if (!Array.isArray(defaultToolbar) || defaultToolbar.length === 0) {
    console.warn("Toolbar JSON cache not ready; skipping toolbar rebuild.");
    return;
  }

  recordToolbarLineProbe("toolbar:updateToolbarState:before-clear");
  cleanupMainToolbarWidgets(toolbar);
  toolbar.innerHTML = "";
  recordToolbarLineProbe("toolbar:updateToolbarState:after-clear");

  if (rebuildDropdowns) {
    rebuildPrebuiltDropdowns();
    recordToolbarLineProbe("toolbar:updateToolbarState:after-rebuildPrebuiltDropdowns");
  } else {
    invalidatePrebuiltDropdowns();
    recordToolbarLineProbe("toolbar:updateToolbarState:skipped-rebuildPrebuiltDropdowns");
  }

  const filteredToolbar = defaultToolbar.filter(item => getToolbarItemState(item, { ...(window.NodevisionState || {}), currentMode }).visible);
  recordToolbarLineProbe("toolbar:updateToolbarState:after-filter", { filteredCount: filteredToolbar.length });

  buildToolbar(toolbar, prepareMainToolbarItems(filteredToolbar));
  recordToolbarLineProbe("toolbar:updateToolbarState:after-buildToolbar", { filteredCount: filteredToolbar.length });
  ensureGlobalToolbarHeightObserver();

  recordToolbarLineProbe("toolbar:updateToolbarState:end");
  console.log("Toolbar updated for mode: " + currentMode);
}

export function updateToolbarState(newState = {}, options = {}) {
  const { rebuildDropdowns = true } = options || {};
  return measureMidiActivation("toolbar:update", () => updateToolbarStateImpl(newState, { ...options, rebuildDropdowns }));
}
