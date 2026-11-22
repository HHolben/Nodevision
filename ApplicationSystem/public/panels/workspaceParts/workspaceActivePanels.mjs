// Nodevision/ApplicationSystem/public/panels/workspaceParts/workspaceActivePanels.mjs
// This module tracks the active Nodevision workspace panel and exposes highlight helpers used by layout and toolbar modules.

import { measureMidiActivation } from "../midiActivationProfile.mjs";
import { logStatus } from "../../StatusBar.mjs";
import { setStatus } from "../../StatusBar.mjs";
import { activatePanelTab, getActivePanelTab } from "../panelTabs.mjs";

export function highlightActiveCell(cell) {
  document.querySelectorAll(".panel-cell").forEach((candidate) => {
    candidate.classList.remove("active-panel");
    candidate.style.outline = "";
  });
  if (cell) cell.classList.add("active-panel");
}

function activatePanelCellImpl(cell, { announce = true } = {}) {
  if (!cell) return null;
  const activeTab = getActivePanelTab(cell);
  if (activeTab) {
    const host = activeTab.contentElement?.querySelector?.('[data-nv-graphical-editor-root]');
    const midi = host?.__nvMidiEditorContext;
    if (midi?.isActive?.() && window.activeCell === cell && window.activePanel === "GraphicalEditor" && window.NodevisionState?.currentMode === "MIDIediting" && window.NodevisionState?.activeEditorFilePath === host.dataset.nvGraphicalEditorPath && window.NodevisionState?.selectedFile === host.dataset.nvGraphicalEditorPath) return cell;
    const viewer = activeTab.contentElement?.querySelector?.('[data-nv-file-view-root]');
    if (viewer && window.activeCell === cell && window.activePanel === "FileView" && window.NodevisionState?.currentMode === (viewer.__nvMidiViewContext ? "MIDIviewing" : "Default") && window.NodevisionState?.activeFileViewPath === viewer.dataset.nvFileViewRenderedPath && window.NodevisionState?.selectedFile === (viewer.dataset.nvFileViewSelectionPath || viewer.dataset.nvFileViewRenderedPath) && window.NodevisionState?.selectedFileIsDirectory === (viewer.dataset.nvFileViewSelectionIsDirectory === "true")) return cell;
    activatePanelTab(cell, activeTab.tabId, { announce });
    return cell;
  }
  window.activeCell = cell;
  const panelId = cell.dataset.id || cell.dataset.panelId || "Unknown";
  const panelClass = cell.dataset.panelClass || "InfoPanel";
  window.activePanel = panelId;
  window.activePanelClass = panelClass;
  window.NodevisionState = window.NodevisionState || {};
  window.NodevisionState.activePanelType = panelClass;
  if (announce) {
    logStatus("Active panel: " + panelId + " (" + panelClass + ")");
    setStatus("Active panel", panelId + " (" + panelClass + ")");
  }
  highlightActiveCell(cell);
  window.dispatchEvent(new CustomEvent("activePanelChanged", { detail: { panel: panelId, cell, panelClass } }));
  return cell;
}

export function activatePanelCell(cell, options) { return measureMidiActivation("workspace:activateCell", () => activatePanelCellImpl(cell, options)); }

export function clearActivePanelSelection({ announce = true } = {}) {
  window.activeCell = null;
  window.activePanel = "";
  window.activePanelClass = "";
  window.__nvActivePanelElement = null;
  window.__nvActiveLegacyUndockedPanel = null;
  window.__nvLastActiveZoomPanPanel = null;
  window.NodevisionState = window.NodevisionState || {};
  window.NodevisionState.activePanelType = "";
  highlightActiveCell(null);
  if (announce) {
    logStatus("No active panel");
    setStatus("Active panel", "None");
  }
  window.dispatchEvent(new CustomEvent("activePanelChanged", { detail: { panel: null, cell: null, panelClass: "" } }));
}

if (typeof window !== "undefined") window.highlightActiveCell = highlightActiveCell;
