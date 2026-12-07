// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewParts/ResolveNotebookDocumentLink.mjs
// This module implements resolve Notebook Document Link behavior for the FileView feature. Its dependencies and instance state are supplied explicitly so other editor instances remain independent.

import { uniqueValues } from "./RetainFileViewSelectionFollower.mjs";
import { getActiveFilePath } from "./ShowGraphLinkInFileView.mjs";
import { navigationState } from "./CancelScheduledSelectedFileViewRender.mjs";
import { resolveViewerHref } from "./ResolveViewerHref.mjs";

export function resolveNotebookDocumentLink(rawHref, sourcePath) {
  return resolveViewerHref(rawHref, sourcePath || getActiveFilePath(), window.location.origin);
}

export function getAnchorFromClick(event) {
  const path = typeof event.composedPath === "function" ? event.composedPath() : [];
  for (const node of path) {
    if (!node || node.nodeType !== 1) continue;
    if (typeof node.matches === "function" && node.matches("a[href]")) return node;
    if (typeof node.closest === "function") {
      const anchor = node.closest("a[href]");
      if (anchor) return anchor;
    }
  }
  return event.target?.closest?.("a[href]") || null;
}

export function shouldHandleFileViewLinkClick(event) {
  return !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

export function isNavigatorPanelOpen(panelType) {
  if (panelType === "FileManager") {
    return Boolean(document.getElementById("file-list") && typeof window.revealPathInFileManager === "function");
  }
  if (panelType === "GraphManager") {
    return Boolean(window.getGraphManagerNavigationInstanceId?.() && typeof window.revealPathInGraphManager === "function");
  }
  return false;
}

export function getLinkNavigatorCandidates() {
  const selectionSource = navigationState.getLastFileSelectionPanelType?.();
  const activeInfoPanel = window.NodevisionState?.activePanelType;
  return uniqueValues([activeInfoPanel === "FileManager" || activeInfoPanel === "GraphManager" ? activeInfoPanel : null,
    navigationState.getLastInfoPanelType?.(), selectionSource, "FileManager", "GraphManager"]);
}
