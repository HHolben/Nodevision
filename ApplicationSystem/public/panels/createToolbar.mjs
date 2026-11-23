// Nodevision/ApplicationSystem/public/panels/createToolbar.mjs
// This file defines browser-side create Toolbar logic for the Nodevision UI. It renders interface components and handles user interactions.
import { measureMidiActivation } from "./midiActivationProfile.mjs";
import {sessionActionAvailable} from "../Sessions/SessionActionAvailability.mjs";

import { getActiveAnalysisTools } from '../RasterAnalysis/AnalysisToolsContext.mjs';
import { createPanel } from '/panels/panelManager.mjs';
import { dockPanel } from '/panels/panelControls.mjs';
import { loadCallback } from "/callbackLoader.mjs";
import { setStatus } from "./../StatusBar.mjs";
import { getSnapshot as getEditorAttentionSnapshot, subscribe as subscribeEditorAttention } from "../EditorAttentionState.mjs";
import { svgClickTraceMark } from "../SvgClickFeedbackTrace.mjs";
import { evaluateToolbarItemState } from "./toolbarConditions.mjs";
import { ensureSingleContextualToolbarRender } from "./contextualToolbarRegistry.mjs";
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
let prebuiltDropdownsDirty = false;
const toolbarScriptModuleCache = new Map();
const TOOLBAR_SEARCH_HEADING = "SearchBar";
const TOOLBAR_USER_HEADING = "User";
const USER_TOOLBAR_ICON = "icons/UserIcon.svg";
const TOOLBAR_DROPDOWN_VIEWPORT_MARGIN = 8;
const TOOLBAR_DROPDOWN_CLOSE_DELAY_MS = 450;
const TOOLBAR_DROPDOWN_SAFE_ZONE_PX = 14;
const TOOLBAR_HIGHLIGHT_SOUND_URLS = [
  "/soundEffects/Tic.wav",
  "/soundEffects/Tic.mp3"
];
let lastToolbarHighlightSoundAt = 0;
let toolbarSessionIdentity = null;
let toolbarSessionIdentityLoaded = false;
let toolbarSessionIdentityPromise = null;
const toolbarDropdownCloseTimers = new WeakMap();
const toolbarDropdownPointer = { x: 0, y: 0, hasPosition: false };

function recordToolbarLineProbe(label, detail = {}) {
  if (window.NodevisionSvgClickFeedbackTrace) svgClickTraceMark(label, detail);
  const probe = window.__nvSvgLinePointerProbe;
  if (!Array.isArray(probe)) return;
  try {
    probe.push({ label, time: performance.now(), ...detail });
  } catch {}
}

if (typeof window !== "undefined" && typeof document !== "undefined" && !window.__nvToolbarDropdownPointerBound) {
  document.addEventListener("pointermove", (event) => {
    toolbarDropdownPointer.x = event.clientX;
    toolbarDropdownPointer.y = event.clientY;
    toolbarDropdownPointer.hasPosition = true;
  }, { passive: true });
  window.__nvToolbarDropdownPointerBound = true;
}

function playToolbarHighlightSound() {
  const now = Date.now();
  if (now - lastToolbarHighlightSoundAt < 55) return;
  lastToolbarHighlightSoundAt = now;

  const tryUrl = (url) => {
    if (!url) return Promise.resolve(false);
    const audio = new Audio(url);
    audio.preload = "auto";
    audio.volume = 0.95;
    try {
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === "function") {
        return playPromise.then(() => true).catch(() => false);
      }
      return Promise.resolve(true);
    } catch {
      return Promise.resolve(false);
    }
  };

  tryUrl(TOOLBAR_HIGHLIGHT_SOUND_URLS[0]).then((ok) => {
    if (ok) return;
    return tryUrl(TOOLBAR_HIGHLIGHT_SOUND_URLS[1]);
  }).catch(() => {});
}

window.NodevisionState = window.NodevisionState || {
  activePanelType: null,
  fileIsDirty: false,
  selectedFile: null,
  currentMode: "Default",
  virtualWorldMode: "survival",
  activeActionHandler: null,
};

if (!window.__nvToolbarUserPreferencesBound) {
  window.addEventListener("nodevision-user-preferences-changed", (evt) => {
    const preferences = evt?.detail?.preferences;
    if (!preferences || typeof preferences !== "object") return;
    window.NodevisionUserPreferences = {
      ...(window.NodevisionUserPreferences || {}),
      ...preferences,
    };
    if (toolbarDataCache["defaultToolbar.json"]) {
      updateToolbarState({ userPreferences: window.NodevisionUserPreferences });
    }
  });
  window.__nvToolbarUserPreferencesBound = true;
}

function normalizeToolbarFilePath(value) {
  let cleaned = String(value || "").trim();
  if (!cleaned) return "";

  try {
    const parsed = new URL(cleaned, window.location.origin);
    cleaned = parsed.pathname || cleaned;
  } catch {
    // Keep path-like values that are not valid URLs.
  }

  cleaned = cleaned
    .replace(/\\/g, "/")
    .replace(/[?#].*$/, "")
    .replace(/^https?:\/\/[^/]+/i, "")
    .replace(/^\/+/, "");

  if (cleaned.toLowerCase().startsWith("notebook/")) {
    cleaned = cleaned.slice("Notebook/".length);
  }

  return cleaned.trim();
}

function resolveToolbarActiveFilePath(state = window.NodevisionState || {}) {
  const mode = String(state.currentMode || "");
  const viewerModeActive = mode === "Default" || mode === "HTMLviewing" || mode === "PDF Viewing" || mode.endsWith("viewing") || mode.endsWith("Viewing");
  const candidates = viewerModeActive ? [
    state.activeFileViewPath,
    window.currentActiveFilePath,
    window.selectedFilePath,
    state.selectedFile,
    window.ActiveNode,
    window.filePath,
    state.activeEditorFilePath,
  ] : [
    state.activeEditorFilePath,
    window.currentActiveFilePath,
    window.selectedFilePath,
    state.selectedFile,
    window.ActiveNode,
    window.filePath,
    state.activeFileViewPath,
  ];

  for (const candidate of candidates) {
    const normalized = normalizeToolbarFilePath(candidate);
    if (normalized) return normalized;
  }

  return "";
}

function isToolbarActiveFileIno(state = window.NodevisionState || {}) {
  return resolveToolbarActiveFilePath(state).toLowerCase().endsWith(".ino");
}

function isToolbarActiveFileHtml(state = window.NodevisionState || {}) {
  return new Set(["html", "htm", "xhtml"]).has((resolveToolbarActiveFilePath(state).split(".").pop() || "").toLowerCase());
}

function isToolbarActiveFilePdf(state = window.NodevisionState || {}) {
  return (resolveToolbarActiveFilePath(state).split(".").pop() || "").toLowerCase() === "pdf";
}

function isToolbarActiveFileCsv(state = window.NodevisionState || {}) {
  return new Set(["csv", "tsv"]).has((resolveToolbarActiveFilePath(state).split(".").pop() || "").toLowerCase());
}

function isToolbarActiveFileDirectory(state = window.NodevisionState || {}) {
  const activePath = normalizeToolbarFilePath(resolveToolbarActiveFilePath(state));
  if (!activePath) return false;
  const fileManagerItems = document.querySelectorAll("#file-list a.file, #file-list a.folder");
  for (const item of fileManagerItems) {
    if (normalizeToolbarFilePath(item?.dataset?.fullPath) === activePath && item?.dataset?.isDirectory === "true") return true;
  }
  return false;
}

function canToolbarActiveFileConvertToEpub(state = window.NodevisionState || {}) {
  return isToolbarActiveFileHtml(state) || isToolbarActiveFileDirectory(state);
}

function isToolbarActiveFilePatternExportable(pathValue = "") {
  const activePath = normalizeToolbarFilePath(pathValue || resolveToolbarActiveFilePath());
  const ext = (activePath.split(".").pop() || "").toLowerCase();
  return ext === "stl" || ext === "scad";
}

if (!window.__nvShowSubToolbarEventBound) {
  window.addEventListener("nv-show-subtoolbar", (evt) => {
    const detail = evt?.detail || {};
    const heading = detail.heading || "";
    if (!heading) return;
    showSubToolbar(heading, {
      force: Boolean(detail.force),
      toggle: detail.toggle !== false,
    });
  });
  window.__nvShowSubToolbarEventBound = true;
}

if (!window.__nvSubToolbarActivePanelPruneBound) {
  window.addEventListener("activePanelChanged", () => clearStaleNavigatorSubToolbar());
  window.__nvSubToolbarActivePanelPruneBound = true;
}

function hideCurrentSubToolbar() {
  if (subToolbarContainer) {
    subToolbarContainer.style.display = "none";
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

function setActivePanelContextFromHeader(headerEl) {
  if (!headerEl) return;

  const panel = headerEl.closest(".panel");
  const legacyUndocked = headerEl.closest(".undocked-panel-float");
  const owningCell = (
    panel?.closest(".panel-cell") ||
    headerEl.closest(".panel-cell") ||
    panel?.__nvDefaultDockCell ||
    null
  );

  if (panel) {
    window.__nvActivePanelElement = panel;
    window.__nvActiveLegacyUndockedPanel = null;
    window.activePanel = panel.dataset.instanceName || panel.dataset.instanceId || "Panel";
    window.activePanelClass = panel.dataset.panelClass || "GenericPanel";
  } else {
    window.__nvActivePanelElement = null;
    window.__nvActiveLegacyUndockedPanel = legacyUndocked || null;
    if (legacyUndocked) {
      window.activePanel = "UndockedPanel";
      window.activePanelClass = "FloatingPanel";
      window.NodevisionState.activePanelType = "FloatingPanel";
    }
  }

  window.NodevisionState = window.NodevisionState || {};
  if (window.activePanelClass) {
    window.NodevisionState.activePanelType = window.activePanelClass;
  }

  if (owningCell && owningCell.classList?.contains("panel-cell")) {
    window.activeCell = owningCell;
    const panelIdFromCell = owningCell.dataset.id || window.activePanel || "Unknown";
    const panelClassFromCell = owningCell.dataset.panelClass || window.activePanelClass || "InfoPanel";
    window.activePanel = panelIdFromCell;
    window.activePanelClass = panelClassFromCell;
    window.NodevisionState.activePanelType = panelClassFromCell;

    if (window.highlightActiveCell) {
      window.highlightActiveCell(owningCell);
    } else {
      document.querySelectorAll(".panel-cell").forEach((c) => {
        c.style.outline = "";
      });
      owningCell.style.outline = "2px solid #0078d7";
    }

    window.dispatchEvent(new CustomEvent("activePanelChanged", {
      detail: {
        panel: panelIdFromCell,
        cell: owningCell,
        panelClass: panelClassFromCell,
      },
    }));
  } else {
    window.activeCell = null;
  }
}

if (!window.__nvPanelHeaderLayoutBound) {
  document.addEventListener("click", (evt) => {
    const header = evt.target?.closest?.(".panel-header, .undocked-panel-header");
    if (!header) return;

    if (evt.target?.closest?.("button, a, input, select, textarea")) return;

    // Standard .panel headers manage their own click/drag suppression.
    if (header.closest(".panel")) return;

    setActivePanelContextFromHeader(header);
    showSubToolbar("Layout Controls", { force: false, toggle: false });
  }, true);
  window.__nvPanelHeaderLayoutBound = true;
}


// === Helper: Check toolbar item conditions ===
function getToolbarItemState(item, state = window.NodevisionState || {}) {
  const activePatternPath = resolveToolbarActiveFilePath(state);
  const modelExportContext = window.NodevisionModelExportContext || {};
  const contextPatternPath = normalizeToolbarFilePath(modelExportContext.filePath || modelExportContext.path || "");
  const modelPatternContextMatchesActiveFile = Boolean(
    activePatternPath && (!contextPatternPath || contextPatternPath === activePatternPath)
  );
  const enhancedState = {
    ...state,
    activeFileIsIno: isToolbarActiveFileIno(state),
    activeFileIsHtml: isToolbarActiveFileHtml(state),
    activeFileIsPdf: isToolbarActiveFilePdf(state),
    activeFileIsCsv: isToolbarActiveFileCsv(state),
    activeAnalysisToolsAvailable: Boolean(getActiveAnalysisTools()),
    activeFileIsSvg: resolveToolbarActiveFilePath(state).toLowerCase().endsWith(".svg"),
    activeFileIsReadablePage: isToolbarActiveFileHtml(state) || isToolbarActiveFilePdf(state),
    worldMapNotCreature: !window.VRWorldContext?.currentWorldDefinition?.metadata?.creature,
    activeFileCanConvertToEpub: canToolbarActiveFileConvertToEpub(state),
    modelCanExport2DPattern: Boolean(
      typeof modelExportContext.export2DPattern === "function"
        && modelPatternContextMatchesActiveFile
        && isToolbarActiveFilePatternExportable(activePatternPath)
    ),
    requiresFile: Boolean(state.selectedFile || state.activeEditorFilePath || resolveToolbarActiveFilePath(state)),
  };
  const itemState = evaluateToolbarItemState(item, {
    state: enhancedState,
    attentionSnapshot: getEditorAttentionSnapshot(),
    conditionResolvers: window.NodevisionToolbarConditions || {},
  });
  if (item.checkedStateKey) {
    itemState.checked = Boolean(enhancedState[item.checkedStateKey]);
  }
  return itemState;
}

function checkToolbarConditions(item, state = window.NodevisionState || {}) {
  return getToolbarItemState(item, state).visible;
}

function applyToolbarButtonState(button, itemState) {
  if (!button || !itemState) return;
  const disabled = itemState.enabled === false;
  button.disabled = disabled;
  button.setAttribute("aria-disabled", String(disabled));
  button.classList.toggle("nv-toolbar-button-disabled", disabled);
  if (Object.prototype.hasOwnProperty.call(itemState, "checked")) {
    button.setAttribute("aria-pressed", itemState.checked ? "true" : "false");
    button.classList.toggle("nv-toolbar-button-active", Boolean(itemState.checked));
  } else {
    button.removeAttribute("aria-pressed");
    button.classList.remove("nv-toolbar-button-active");
  }
  if (disabled && itemState.disabledReason) {
    const baseTitle = button.dataset.tooltipText || button.title || "";
    const nextTitle = baseTitle.includes(itemState.disabledReason)
      ? baseTitle
      : `${baseTitle}${baseTitle ? "\n" : ""}${itemState.disabledReason}`;
    button.title = nextTitle;
    button.setAttribute("aria-description", itemState.disabledReason);
  } else {
    button.removeAttribute("aria-description");
  }
}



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

function resolveToolbarContextHandler(item) {
  let contextName = String(item?.routeToContext || "").trim();
  const conditions = item?.conditions || {};
  if (!contextName && (
    Object.prototype.hasOwnProperty.call(conditions, "glbCanInsertBone") ||
    Object.prototype.hasOwnProperty.call(conditions, "glbCanInsertPrimitive") ||
    Object.prototype.hasOwnProperty.call(conditions, "glbCanEditMesh")
  )) {
    contextName = "GLBEditorContext";
  }
  if (!contextName) return null;
  const context = window[contextName];
  if (!context) return null;
  if (typeof context.handleToolbarAction === "function") return context.handleToolbarAction.bind(context);
  if (typeof context.handleAction === "function") return context.handleAction.bind(context);
  return null;
}

function runToolbarItemCallback(item) {
  if (!item?.callbackKey) return;
  const contextHandler = resolveToolbarContextHandler(item);
  if (typeof contextHandler === "function") {
    const handled = contextHandler(item.callbackKey, item);
    if (handled !== false) return;
  }
  if (item.routeToActivePanel) {
    const handler = window.NodevisionState?.activeActionHandler;
    if (typeof handler === "function") {
      const handled = handler(item.callbackKey, item);
      if (handled !== false) return;
    }
  }
  if (item.ToolbarCategory) handleToolbarClick(item.ToolbarCategory, item.callbackKey);
}

function dropdownsAreRelated(a, b) {
  return !!(a && b && (a === b || a.contains?.(b) || b.contains?.(a)));
}

function toolbarDropdownElementIsHovered(dropdown, anchor) {
  return Boolean(
    dropdown?.matches?.(":hover") ||
    anchor?.matches?.(":hover")
  );
}

function pointInToolbarRect(rect, point, padding = 0) {
  if (!rect || !point?.hasPosition) return false;
  return point.x >= rect.left - padding
    && point.x <= rect.right + padding
    && point.y >= rect.top - padding
    && point.y <= rect.bottom + padding;
}

function toolbarDropdownPointerInSafeZone(dropdown, anchor) {
  if (!dropdown || !anchor || !toolbarDropdownPointer.hasPosition) return false;
  const dropdownRect = dropdown.getBoundingClientRect();
  const anchorRect = anchor.getBoundingClientRect();
  if (pointInToolbarRect(dropdownRect, toolbarDropdownPointer, TOOLBAR_DROPDOWN_SAFE_ZONE_PX)) return true;
  if (pointInToolbarRect(anchorRect, toolbarDropdownPointer, TOOLBAR_DROPDOWN_SAFE_ZONE_PX)) return true;

  const bridgeRect = {
    left: Math.min(anchorRect.left, dropdownRect.left),
    right: Math.max(anchorRect.right, dropdownRect.right),
    top: Math.min(anchorRect.bottom, dropdownRect.top),
    bottom: Math.max(anchorRect.bottom, dropdownRect.top),
  };
  return pointInToolbarRect(bridgeRect, toolbarDropdownPointer, TOOLBAR_DROPDOWN_SAFE_ZONE_PX);
}

function clearToolbarDropdownCloseTimer(dropdown) {
  const timer = toolbarDropdownCloseTimers.get(dropdown);
  if (!timer) return;
  clearTimeout(timer);
  toolbarDropdownCloseTimers.delete(dropdown);
}

function closeToolbarDropdown(dropdown) {
  if (!dropdown) return;
  clearToolbarDropdownCloseTimer(dropdown);
  dropdown.style.display = "none";
  const trigger = dropdown.parentElement?.querySelector?.(":scope > .toolbar-main-button, :scope > .toolbar-dropdown-button");
  trigger?.setAttribute?.("aria-expanded", "false");
}

function scheduleToolbarDropdownClose(dropdown, anchor) {
  if (!dropdown) return;
  clearToolbarDropdownCloseTimer(dropdown);
  const timer = setTimeout(() => {
    toolbarDropdownCloseTimers.delete(dropdown);
    if (toolbarDropdownElementIsHovered(dropdown, anchor)) return;
    if (toolbarDropdownPointerInSafeZone(dropdown, anchor)) {
      scheduleToolbarDropdownClose(dropdown, anchor);
      return;
    }
    closeToolbarDropdown(dropdown);
  }, TOOLBAR_DROPDOWN_CLOSE_DELAY_MS);
  toolbarDropdownCloseTimers.set(dropdown, timer);
}

function hideUnrelatedDropdowns(activeDropdown) {
  Object.values(prebuiltDropdowns).forEach((dropdown) => {
    if (!dropdown?.isConnected) return;
    if (!dropdownsAreRelated(dropdown, activeDropdown)) closeToolbarDropdown(dropdown);
  });
}

function positionToolbarDropdown(dropdown, anchor = dropdown?.parentElement) {
  if (!dropdown || !anchor) return;
  dropdown.style.left = "0px";
  dropdown.style.right = "auto";
  dropdown.style.maxWidth = "calc(100vw - " + (TOOLBAR_DROPDOWN_VIEWPORT_MARGIN * 2) + "px)";

  const anchorRect = anchor.getBoundingClientRect();
  const dropdownRect = dropdown.getBoundingClientRect();
  const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 0;
  if (!viewportWidth || dropdownRect.width <= 0) return;

  const minLeft = TOOLBAR_DROPDOWN_VIEWPORT_MARGIN;
  const maxLeft = Math.max(minLeft, viewportWidth - dropdownRect.width - TOOLBAR_DROPDOWN_VIEWPORT_MARGIN);
  const clampedViewportLeft = Math.min(Math.max(anchorRect.left, minLeft), maxLeft);
  dropdown.style.left = Math.round(clampedViewportLeft - anchorRect.left) + "px";
}

function bindToolbarDropdownPanel(dropdown, anchor) {
  if (!dropdown) return;
  dropdown.__nvToolbarDropdownAnchor = anchor || dropdown.__nvToolbarDropdownAnchor || null;
  if (dropdown.__nvToolbarDropdownPanelBound) return;
  dropdown.__nvToolbarDropdownPanelBound = true;
  dropdown.addEventListener("mouseenter", () => clearToolbarDropdownCloseTimer(dropdown));
  dropdown.addEventListener("mouseleave", () => scheduleToolbarDropdownClose(dropdown, dropdown.__nvToolbarDropdownAnchor || anchor));
}

function refreshPrebuiltDropdownForAnchor(dropdown, anchor) {
  if (!prebuiltDropdownsDirty) return dropdown;
  const heading = String(anchor?.dataset?.heading || "").trim();
  rebuildPrebuiltDropdowns();
  const refreshed = heading ? prebuiltDropdowns[heading] : null;
  if (refreshed && refreshed !== dropdown) {
    dropdown?.remove?.();
    anchor?.appendChild?.(refreshed);
    bindToolbarDropdownPanel(refreshed, anchor);
    return refreshed;
  }
  return refreshed || dropdown;
}

function toolbarDropdownForAnchor(anchor, heading, fallback = null) {
  if (!anchor) return fallback;
  const attached = anchor.querySelector?.(":scope > .toolbar-dropdown-panel");
  if (attached) return attached;

  const cached = heading ? prebuiltDropdowns[heading] : null;
  const dropdown = cached || fallback;
  if (!dropdown) return null;

  anchor.appendChild(dropdown);
  bindToolbarDropdownPanel(dropdown, anchor);
  return dropdown;
}

function showToolbarDropdown(dropdown, anchor) {
  dropdown = refreshPrebuiltDropdownForAnchor(dropdown, anchor);
  if (!dropdown) return;
  clearToolbarDropdownCloseTimer(dropdown);
  hideUnrelatedDropdowns(dropdown);
  dropdown.style.display = "block";
  positionToolbarDropdown(dropdown, anchor);
  const trigger = anchor?.querySelector?.(":scope > .toolbar-main-button, :scope > .toolbar-dropdown-button");
  trigger?.setAttribute?.("aria-expanded", "true");
}

// === Dynamic callback loader ===
async function handleToolbarClick(category, key) {
  if(!sessionActionAvailable("toolbar.command"))return;
  const callback = await loadCallback(category.toLowerCase(), key);
  if(sessionActionAvailable("toolbar.command"))callback();
}

function resolveToolbarScriptPath(scriptPath) {
  if (!scriptPath || typeof scriptPath !== "string") return null;
  if (scriptPath.startsWith("/")) return scriptPath;
  const clean = scriptPath.replace(/^\.\//, "");
  return `/ToolbarJSONfiles/${clean}`;
}

async function attachToolbarScript(item, hostElement) {
  const modulePath = resolveToolbarScriptPath(item?.script);
  if (!modulePath) return;

  try {
    let mod = toolbarScriptModuleCache.get(modulePath);
    if (!mod) {
      mod = await import(modulePath);
      toolbarScriptModuleCache.set(modulePath, mod);
    }

    if (!hostElement.__nvToolbarDiscarded && mod && typeof mod.initToolbarWidget === "function") {
      mod.initToolbarWidget(hostElement, item);
    }
  } catch (err) {
    console.warn("Failed to load toolbar script:", modulePath, err);
  }
}

function cleanupMainToolbarWidgets(toolbar) {
  for (const child of toolbar?.children || []) {
    child.__nvToolbarDiscarded = true;
    for (const cleanup of [child.__nvCleanupCursorFamilyWidget, child.__nvCleanupSvgDrawingAssistWidget]) {
      if (typeof cleanup !== "function") continue;
      try { cleanup(); } catch (error) { console.warn("Toolbar widget cleanup failed:", error); }
    }
  }
}

function toolbarItemLabel(item, fallback = "toolbar action") {
  return String(item?.tooltipText || item?.heading || item?.label || item?.shortLabel || fallback).trim() || fallback;
}

const TEMPORARY_TOOLBAR_ICON_KEYWORDS = [
  ["merge", "M"],
  ["split", "/"],
  ["column", "C"],
  ["row", "R"],
  ["table", "#"],
  ["image", "IM"],
  ["media", "ME"],
  ["audio", "AU"],
  ["video", "VI"],
  ["model", "3D"],
  ["world", "W"],
  ["graph", "G"],
  ["terminal", ">_"],
  ["settings", "*"],
  ["search", "?"],
  ["user", "@"],
  ["link", "@"],
  ["file", "F"],
  ["folder", "D"],
  ["edit", "E"],
  ["draw", "~"],
  ["delete", "X"],
  ["remove", "X"],
  ["close", "X"],
  ["clear", "X"],
  ["download", "DL"],
  ["upload", "UP"],
  ["import", "IN"],
  ["export", "EX"],
  ["add", "+"],
  ["insert", "+"],
  ["new", "+"],
  ["open", ">"],
  ["save", "S"],
];

function trimToolbarGlyph(value, maxLength = 3) {
  return Array.from(String(value || "").trim()).slice(0, maxLength).join("");
}

function toolbarTemporaryIconText(item) {
  const explicit = trimToolbarGlyph(item?.temporaryIcon || item?.iconText || item?.emoji || item?.glyph);
  if (explicit) return explicit;

  const shortLabel = trimToolbarGlyph(item?.shortLabel);
  if (shortLabel) return shortLabel;

  const label = toolbarItemLabel(item, "");
  const normalizedLabel = label.toLowerCase();
  for (const [keyword, glyph] of TEMPORARY_TOOLBAR_ICON_KEYWORDS) {
    if (normalizedLabel.includes(keyword)) return glyph;
  }

  const words = label.match(/[A-Za-z0-9]+/g) || [];
  if (words.length > 1) {
    return words.slice(0, 2).map((word) => word.charAt(0)).join("").toUpperCase();
  }
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return "?";
}

function toolbarHotkeyText(item) {
  const raw = item?.hotkeyText ?? item?.shortcutText ?? item?.hotkey ?? item?.shortcut ?? item?.keybinding ?? "";
  if (Array.isArray(raw)) {
    return raw.map((value) => String(value || "").trim()).filter(Boolean).join(", ");
  }
  return String(raw || "").trim();
}

function toolbarHasHotkeyField(item) {
  if (!item || typeof item !== "object") return false;
  return ["hotkeyText", "shortcutText", "hotkey", "shortcut", "keybinding"]
    .some((key) => Object.prototype.hasOwnProperty.call(item, key));
}

function toolbarShortcutDisplayText(item) {
  return toolbarHotkeyText(item) || (toolbarHasHotkeyField(item) ? "Not assigned" : "");
}

function toolbarTooltipText(item, fallback = "toolbar action") {
  const label = toolbarItemLabel(item, fallback);
  const hotkey = toolbarShortcutDisplayText(item);
  return hotkey ? `${label}\nShortcut: ${hotkey}` : label;
}

function toolbarAriaLabel(item, fallback = "toolbar action") {
  const label = toolbarItemLabel(item, fallback);
  const hotkey = toolbarShortcutDisplayText(item);
  return hotkey ? `${label}. Shortcut: ${hotkey}.` : label;
}

function applyToolbarTooltip(element, item, { aria = false } = {}) {
  if (!element) return;
  const tooltip = toolbarTooltipText(item);
  element.title = tooltip;
  element.dataset.tooltipText = tooltip;
  const hotkey = toolbarHotkeyText(item);
  if (hotkey) element.dataset.hotkeyText = hotkey;
  else delete element.dataset.hotkeyText;
  if (aria) element.setAttribute("aria-label", toolbarAriaLabel(item));
}


function toolbarLogicalHeading(item) {
  return String(item?.toolbarHeading || item?.originalHeading || item?.menuHeading || item?.heading || "").trim();
}

function isSearchToolbarItem(item) {
  return toolbarLogicalHeading(item) === TOOLBAR_SEARCH_HEADING;
}

function isUserToolbarItem(item) {
  return toolbarLogicalHeading(item) === TOOLBAR_USER_HEADING || item?.toolbarSlot === "user";
}

function isConditionalMainToolbarItem(item) {
  return !!item?.conditions && Object.keys(item.conditions).length > 0;
}

function humanizeUsername(value) {
  const clean = String(value || "").trim();
  if (!clean) return "";
  const base = clean.split("@")[0] || clean;
  const words = base.split(/[^A-Za-z0-9]+/).map((part) => part.trim()).filter(Boolean);
  if (!words.length) return clean;
  return words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}

function resolveUserNickname(identity) {
  const candidates = [
    identity?.nickname,
    identity?.displayName,
    identity?.name,
    identity?.profile?.nickname,
    identity?.profile?.displayName,
    identity?.user?.nickname,
    identity?.user?.displayName,
    window.NodevisionUserPreferences?.nickname,
    window.NodevisionUserPreferences?.displayName,
    window.NodevisionUser?.nickname,
    window.NodevisionUser?.displayName,
  ];

  for (const candidate of candidates) {
    const label = String(candidate || "").trim();
    if (label) return label;
  }

  return humanizeUsername(identity?.username || identity?.user?.username || window.NodevisionUser?.username) || "User";
}

async function ensureToolbarSessionIdentity() {
  if (toolbarSessionIdentityLoaded) return toolbarSessionIdentity;
  if (toolbarSessionIdentityPromise) return toolbarSessionIdentityPromise;

  toolbarSessionIdentityPromise = fetch("/api/session", {
    cache: "no-store",
    credentials: "include",
    headers: { Accept: "application/json" },
  })
    .then(async (res) => {
      const payload = await res.json().catch(() => ({}));
      toolbarSessionIdentityLoaded = true;
      toolbarSessionIdentity = payload?.loggedIn === false
        ? null
        : (payload?.identity || payload?.user || null);
      if (toolbarSessionIdentity) {
        window.NodevisionState = window.NodevisionState || {};
        window.NodevisionState.identity = toolbarSessionIdentity;
        window.NodevisionUser = toolbarSessionIdentity;
      }
      return toolbarSessionIdentity;
    })
    .catch((err) => {
      toolbarSessionIdentityLoaded = true;
      toolbarSessionIdentity = null;
      console.warn("Unable to load toolbar user identity:", err);
      return null;
    })
    .finally(() => {
      toolbarSessionIdentityPromise = null;
    });

  return toolbarSessionIdentityPromise;
}

function orderMainToolbarItems(items = []) {
  const standardItems = [];
  const searchItems = [];
  const conditionalItems = [];
  const userItems = [];

  items.forEach((item) => {
    if (isUserToolbarItem(item)) {
      userItems.push(item);
    } else if (isSearchToolbarItem(item)) {
      searchItems.push(item);
    } else if (isConditionalMainToolbarItem(item)) {
      conditionalItems.push(item);
    } else {
      standardItems.push(item);
    }
  });

  return [...standardItems, ...searchItems, ...conditionalItems, ...userItems];
}

function decorateMainToolbarItem(item) {
  if (!isUserToolbarItem(item)) return item;

  const nickname = resolveUserNickname(toolbarSessionIdentity || window.NodevisionState?.identity || null);
  return {
    ...item,
    heading: nickname,
    toolbarHeading: TOOLBAR_USER_HEADING,
    originalHeading: TOOLBAR_USER_HEADING,
    toolbarSlot: "user",
    icon: USER_TOOLBAR_ICON,
    showIconOnMainToolbar: true,
    tooltipText: "User: " + nickname,
  };
}

function prepareMainToolbarItems(items = []) {
  return orderMainToolbarItems(items).map((item) => decorateMainToolbarItem(item));
}

function addMainToolbarWrapperClasses(btnWrapper, item) {
  if (!btnWrapper) return;
  if (isSearchToolbarItem(item)) btnWrapper.classList.add("toolbar-button--search-anchor");
  if (isConditionalMainToolbarItem(item)) btnWrapper.classList.add("toolbar-button--conditional-action");
  if (isUserToolbarItem(item)) btnWrapper.classList.add("toolbar-button--user");
}

function createToolbarIconElement(item, { allowFallback = true } = {}) {
  const makeFallback = () => {
    if (!allowFallback) return null;
    const fallback = document.createElement("span");
    const fallbackText = toolbarTemporaryIconText(item);
    fallback.setAttribute("aria-hidden", "true");
    fallback.className = "nv-toolbar-icon-fallback";
    fallback.dataset.temporaryIcon = "true";
    fallback.dataset.iconLength = String(fallbackText.length);
    fallback.textContent = fallbackText;
    fallback.title = toolbarTooltipText(item, fallbackText);
    return fallback;
  };

  if (item?.icon) {
    const icon = document.createElement("img");
    icon.src = item.icon;
    icon.alt = item.heading || "toolbar icon";
    icon.className = "nv-toolbar-icon";
    icon.addEventListener("error", () => {
      const fallback = makeFallback();
      if (fallback) icon.replaceWith(fallback);
    }, { once: true });
    return icon;
  }

  return makeFallback();
}

function rebuildPrebuiltDropdowns() {
  for (const dropdown of Object.values(prebuiltDropdowns)) {
    clearToolbarDropdownCloseTimer(dropdown);
    dropdown?.remove?.();
  }
  for (const key of Object.keys(prebuiltDropdowns)) {
    delete prebuiltDropdowns[key];
  }

  for (const key in toolbarDataCache) {
    const items = toolbarDataCache[key];
    if (!Array.isArray(items)) continue;
    items.forEach(item => {
      const dropdown = buildDropdownFromItem(item);
      if (dropdown && !prebuiltDropdowns[item.heading]) {
        prebuiltDropdowns[item.heading] = dropdown;
      }
    });
  }
  prebuiltDropdownsDirty = false;
}

function invalidatePrebuiltDropdowns() {
  prebuiltDropdownsDirty = true;
}

let globalToolbarResizeObserver = null;
let globalToolbarResizeListenerInstalled = false;

function updateGlobalToolbarHeightVar() {
  const toolbar = document.querySelector("#global-toolbar");
  if (!toolbar) return;
  const height = Math.ceil(toolbar.getBoundingClientRect().height || toolbar.offsetHeight || 0);
  document.documentElement.style.setProperty("--nv-global-toolbar-height", `${height}px`);
}

function ensureGlobalToolbarHeightObserver() {
  const toolbar = document.querySelector("#global-toolbar");
  if (!toolbar || typeof ResizeObserver === "undefined") {
    updateGlobalToolbarHeightVar();
    return;
  }

  if (globalToolbarResizeObserver) {
    globalToolbarResizeObserver.disconnect();
  }

  globalToolbarResizeObserver = new ResizeObserver(() => updateGlobalToolbarHeightVar());
  globalToolbarResizeObserver.observe(toolbar);
  updateGlobalToolbarHeightVar();

  if (!globalToolbarResizeListenerInstalled) {
    globalToolbarResizeListenerInstalled = true;
    window.addEventListener("resize", updateGlobalToolbarHeightVar, { passive: true });
  }
}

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

  // ✅ Prebuild dropdowns for each heading
  rebuildPrebuiltDropdowns();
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
function buildToolbar(container, items, parentHeading = null) {
  const state = window.NodevisionState;
  const isDropdownContainer = container?.dataset?.toolbarDropdown === "true";

  items.forEach(item => {
    if (item.parentHeading && !parentHeading) return;
    const itemState = getToolbarItemState(item, state);
    if (!itemState.visible) return;
    const menuHeading = toolbarLogicalHeading(item);

    // Inline custom content widget (e.g., search bar)
    if (item.content) {
      const contentWrapper = document.createElement("div");
      contentWrapper.className = "toolbar-inline-widget";
      contentWrapper.dataset.heading = menuHeading || item.heading || "";
      if (!isDropdownContainer) addMainToolbarWrapperClasses(contentWrapper, item);
      applyToolbarTooltip(contentWrapper, item);
      contentWrapper.innerHTML = item.content;
      container.appendChild(contentWrapper);
      attachToolbarScript(item, contentWrapper);
      return;
    }

    const btnWrapper = document.createElement("div");
    btnWrapper.className = isDropdownContainer
      ? "toolbar-button toolbar-button--dropdown-item"
      : "toolbar-button toolbar-button--main-item";
    btnWrapper.dataset.heading = menuHeading || item.heading || "";
    if (!isDropdownContainer) addMainToolbarWrapperClasses(btnWrapper, item);

    const btn = document.createElement("button");
    btn.className = isDropdownContainer ? "toolbar-dropdown-button" : "toolbar-main-button";
    btn.textContent = item.heading;
    applyToolbarTooltip(btn, item, { aria: true });
    applyToolbarTooltip(btnWrapper, item);
    applyToolbarButtonState(btn, itemState);

    // Dropdown entries are icon + text; selected main toolbar items can opt in.
    if (isDropdownContainer || item.showIconOnMainToolbar === true || isUserToolbarItem(item)) {
      const iconEl = createToolbarIconElement(item, { allowFallback: true });
      if (iconEl) btn.prepend(iconEl);
    }

    btnWrapper.appendChild(btn);
    btn.addEventListener("mouseenter", playToolbarHighlightSound);

    // Dropdown handling
    const dropdown = prebuiltDropdowns[menuHeading];
    const currentDropdown = () => dropdown ? toolbarDropdownForAnchor(btnWrapper, menuHeading, dropdown) : null;
    if (dropdown) {
      btn.setAttribute("aria-haspopup", "menu");
      btn.setAttribute("aria-expanded", "false");
      toolbarDropdownForAnchor(btnWrapper, menuHeading, dropdown);
      btnWrapper.addEventListener("mouseenter", () => {
        playToolbarHighlightSound();
        showToolbarDropdown(currentDropdown(), btnWrapper);
      });
      btnWrapper.addEventListener("mouseleave", () => {
        scheduleToolbarDropdownClose(currentDropdown(), btnWrapper);
      });
    }

    // Click
    btn.addEventListener("click", e => {
      e.stopPropagation();
      if (btn.disabled || btn.getAttribute("aria-disabled") === "true") return;

      const activeDropdown = currentDropdown();

      // Close other dropdowns
      hideUnrelatedDropdowns(activeDropdown);

// === Panel handling ===
if (item.panelTemplateId || item.panelTemplate) {
  const templateId = item.panelTemplateId || item.panelTemplate;
  const panelType = item.panelType || "ViewPanels"; // Default for top-level panels

  const event = new CustomEvent("toolbarAction", {
    detail: {
      id: templateId,
      type: panelType,
      replaceActive: item.replaceActive === true,
      panelVars: { ...(item.defaultInstanceVars || {}) }
    }
  });
  window.dispatchEvent(event);
}


      // Script import
      if (item.script) attachToolbarScript(item, btnWrapper);

      runToolbarItemCallback(item);

      // Sub-toolbar
      // Priority rule:
      // If this item HAS a dropdown, do NOT open a sub-toolbar.
      // Some actions (like Draw -> Color) render their own custom sub-toolbar.
      if (activeDropdown) {
        showToolbarDropdown(activeDropdown, btnWrapper);
      } else if (item.preventAutoSubToolbar !== true) {
        if (subToolbarContainer) showSubToolbar(menuHeading);
      }

    });

    container.appendChild(btnWrapper);
  });
}

// === Build dropdown from toolbar item ===
function buildDropdownFromItem(item) {
  if (!item.heading) return null;
  if (item.preventDropdown === true) return null;
  const state = window.NodevisionState || {};
  const normalizedHeading = item.heading.toLowerCase();
  const jsonName = normalizedHeading + "Toolbar.json";
  const fileItems = toolbarDataCache[jsonName] || [];
  const nestedChildren = fileItems.length ? [] : toolbarChildrenForHeading(item.heading);
  const subItems = fileItems.length ? fileItems : nestedChildren;

  const directChildren = subItems.filter((i) => i.parentHeading === item.heading);
  const rootItems = subItems.filter((i) => !i.parentHeading);
  const filterByState = (items) => items.filter((subItem) => checkToolbarConditions(subItem, state));

  // Toolbar files can mix root-level menu entries with direct children of the
  // main toolbar heading. Preserve JSON order so legacy sections such as
  // Insert Text and Media stay visible beside newer direct Insert tools.
  const hasRootItems = rootItems.length > 0;
  const hasDirectChildren = directChildren.length > 0;
  let candidateTopItems = [];

  if (hasRootItems && hasDirectChildren) {
    candidateTopItems = subItems.filter((subItem) => {
      return !subItem.parentHeading || subItem.parentHeading === item.heading;
    });
  } else if (hasDirectChildren) {
    candidateTopItems = directChildren;
  } else {
    candidateTopItems = rootItems;
  }

  let topItems = filterByState(candidateTopItems);
  if (!topItems.length && hasDirectChildren) {
    topItems = filterByState(rootItems);
  }

  // MIDI Insert menu should only show MIDI-scoped actions.
  if (state.currentMode === "MIDIediting" && item.heading === "Insert") {
    topItems = topItems.filter((subItem) => {
      const modes = Array.isArray(subItem?.modes) ? subItem.modes : (subItem?.modes ? [subItem.modes] : []);
      return modes.includes("MIDIediting");
    });
  }

  if (state.currentMode === "ArduinoBlockEditing" && item.heading === "Insert") {
    topItems = topItems.filter((subItem) => {
      const modes = Array.isArray(subItem?.modes) ? subItem.modes : (subItem?.modes ? [subItem.modes] : []);
      return modes.includes("ArduinoBlockEditing");
    });
  }

  if (!topItems.length) return null;

  const dropdown = document.createElement("div");
  dropdown.className = "toolbar-dropdown-panel";
  dropdown.dataset.toolbarDropdown = "true";

  buildToolbar(dropdown, topItems, item.heading);

  return dropdown;
}




function toolbarSubItemInstanceKey(item = {}, index = 0) {
  return [
    item.parentHeading || item.toolbarHeading || currentSubToolbarHeading || "sub-toolbar",
    item.heading || item.label || item.shortLabel || "item",
    item.callbackKey || item.script || item.panelTemplateId || item.panelTemplate || item.ToolbarCategory || "action",
    index,
  ].map(value => String(value || "").trim()).join("::");
}

// === Build sub-toolbar ===
function buildSubToolbar(items, container = subToolbarContainer) {
  if (!container) return;
  const state = window.NodevisionState || {};

  // Clear + FORCE visibility (fixes "disappearing" bug)
  container.innerHTML = "";
  Object.assign(container.style, {
    display: "flex",
  });

  items.forEach((item, index) => {
    const itemState = getToolbarItemState(item, state);
    if (!itemState.visible) return;

    const hasWidgetContent = typeof item?.content === "string" && item.content.trim() !== "";
    if (hasWidgetContent || item.script) {
      const host = document.createElement("div");
      host.className = "nv-subtoolbar-widget";
      host.dataset.nvContextualToolbarInstance = toolbarSubItemInstanceKey(item, index);
      host.classList.add("nv-subtoolbar-widget--compact-script");
      applyToolbarTooltip(host, item);
      if (hasWidgetContent) {
        host.innerHTML = item.content;
      }
      if (item.script) {
        attachToolbarScript(item, host);
      }
      container.appendChild(host);
      return;
    }

    const btn = document.createElement("button");
    btn.className = "nv-subtoolbar-icon-btn";
    btn.dataset.nvContextualToolbarInstance = toolbarSubItemInstanceKey(item, index);
    applyToolbarTooltip(btn, item, { aria: true });
    applyToolbarButtonState(btn, itemState);

    // Sub-toolbar is icon-only.
    const iconEl = createToolbarIconElement(item, { allowFallback: true });
    if (iconEl) btn.appendChild(iconEl);
    btn.addEventListener("mouseenter", playToolbarHighlightSound);

    btn.addEventListener("click", e => {
      e.stopPropagation();
      if (btn.disabled || btn.getAttribute("aria-disabled") === "true") return;

      if (item.panelTemplateId || item.panelTemplate) {
        const templateId = item.panelTemplateId || item.panelTemplate;
        const moduleName = templateId
          .replace(".json", "")
          .replace("Panel", "")
          .replace("panel", "")
          .replace(/^\w/, c => c.toUpperCase());

        const panelType = item.panelType || "InfoPanel";
        createPanel(moduleName, panelType, item.defaultInstanceVars || {});
      }

      runToolbarItemCallback(item);
    });

    container.appendChild(btn);
  });
}


// === Show sub-toolbar ===
function showSubToolbar(panelHeading, options = {}) {
  if (!subToolbarContainer) return;
  const { force = false, toggle = true } = options || {};
  const state = window.NodevisionState || {};

  if (
    !force &&
    currentSubToolbarHeading === panelHeading &&
    subToolbarContainer.style.display !== "none" &&
    subToolbarContainer.childElementCount > 0
  ) {
    return;
  }

  if (toggle && !force && currentSubToolbarHeading === panelHeading) {
    subToolbarContainer.style.display = "none";
    subToolbarContainer.innerHTML = "";
    currentSubToolbarHeading = null;
    return;
  }

  // Find all matching sub-items
  let items = [];
  for (const key in toolbarDataCache) {
    const set = toolbarDataCache[key];
    if (!Array.isArray(set)) continue;
    const matches = set.filter(i => i.parentHeading === panelHeading);
    if (matches.length) items.push(...matches);
  }
  items = items.filter((item) => checkToolbarConditions(item, state));

  if (!items.length) {
    subToolbarContainer.style.display = "none";
    currentSubToolbarHeading = null;
    return;
  }

  ensureSingleContextualToolbarRender(subToolbarContainer, panelHeading, () => buildSubToolbar(items), { force: true });
  currentSubToolbarHeading = panelHeading;
}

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
