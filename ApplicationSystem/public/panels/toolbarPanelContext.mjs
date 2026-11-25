// Nodevision/ApplicationSystem/public/panels/toolbarPanelContext.mjs
// This module synchronizes toolbar context when legacy floating-panel headers are selected. It installs the shared header listener once and delegates sub-toolbar display to the toolbar owner.

// Preserve the active panel and workspace cell before publishing the layout controls.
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

export function installToolbarPanelContext(showSubToolbar) {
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


}
