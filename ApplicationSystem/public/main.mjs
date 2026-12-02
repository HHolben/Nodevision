// Nodevision/ApplicationSystem/public/main.mjs
// This file defines browser-side main logic for the Nodevision UI. It renders interface components and handles user interactions.

import "/ToolbarCallbacks/file/saveFile.mjs"; // registers saveFile/saveCurrentFile globally
import "/KeyboardShortcuts/ShortcutSave.js"; // installs Ctrl+S shortcut handler
import { createToolbar } from './panels/createToolbar.mjs';
import { clearActivePanelSelection, ensureWorkspace, loadDefaultLayout, renderLayout } from "./panels/workspace.mjs";
import { applySerializedWorkspaceCollapseState, installWorkspaceLayoutCollapse } from "./panels/workspaceLayoutCollapseIntegration.mjs";
import { initStatusBar } from "./StatusBar.mjs";
import { handleDesktopOpenStartup } from "./DesktopOpenClient.mjs";
import { installToolbarPanelDeselection } from "./panels/toolbarPanelDeselection.mjs";
import { installPanelZoomShortcuts } from "./panels/panelZoomPan.mjs";
import { installHyperlinkSelectionTracking } from "./ToolbarCallbacks/edit/hyperlinkSelection.mjs";
import { installNodevisionMediaFallbackRuntime } from "./utils/mediaFallbackRuntime.mjs";
import { createPerformanceOperation } from "./PerformanceDiagnostics.mjs";
import { initializeApplicationDeviceService } from "./DeviceManagement/ApplicationDeviceLifecycle.mjs";
import { initializeFpsOverlayFromPreference } from "./FpsOverlay.mjs";


// Start the device service without enumeration or hardware access.
try { initializeApplicationDeviceService(); } catch (error) { console.warn("Device service unavailable:", error); }

//Initialize the status bar:
initStatusBar();

async function initNodevision() {
  const perf = createPerformanceOperation("browser startup");
  try {
    await createToolbar("#global-toolbar");
    initializeFpsOverlayFromPreference();
    perf.mark("toolbar");
    installHyperlinkSelectionTracking();
    installNodevisionMediaFallbackRuntime(document);
    installPanelZoomShortcuts();
    installToolbarPanelDeselection(clearActivePanelSelection);

    const workspace = ensureWorkspace();
    installWorkspaceLayoutCollapse(workspace);
    perf.mark("workspace");
    console.log("Workspace initialized:", workspace);

    const layout = await loadDefaultLayout();
    perf.mark("default-layout", { hasLayout: Boolean(layout) });
    console.log("Fetched layout file:", layout);

    const root = layout?.workspace || layout;
    if (root?.children?.length > 0) {
      console.log("Loaded declarative layout:", root);
      await Promise.resolve(renderLayout(root, workspace));
      applySerializedWorkspaceCollapseState(workspace, root);
      perf.mark("render-layout");
      clearActivePanelSelection({ announce: false });
    } else {
      console.warn("No valid DefaultLayout.json found, using fallback layout.");
    }

    addDividers();
    perf.end({ success: true });
    setTimeout(() => {
      handleDesktopOpenStartup().catch((err) => console.error("Desktop open startup failed:", err));
    }, 250);
  } catch (err) {
    perf.end({ success: false, error: err?.message || String(err) });
    console.error("Error during initialization:", err);
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initNodevision);
} else {
  initNodevision();
}

/**
 * Adds horizontal and vertical divider styling between layout cells.
 */
function addDividers() {
  const style = document.createElement("style");
  style.textContent = `
    #workspace {
      display: flex;
      flex-direction: column;
      flex: 1 1 auto;
      min-height: 0;
      overflow: hidden;
    }

    /* General layout styling */
    .layout-row {
      display: flex;
      flex-direction: row;
      flex: 1;
      border-bottom: 3px solid #333; /* Horizontal divider */
    }

    .layout-column {
      display: flex;
      flex-direction: column;
      flex: 1;
      border-right: 3px solid #333; /* Vertical divider */
    }

    .layout-cell {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      border: 1px solid #444;
      background-color: #1e1e1e;
      color: white;
      overflow: auto;
    }

    .divider {
      width: 10px;
      background: #555;
      cursor: col-resize;
      flex: 0 0 auto;
      z-index: 10;
      touch-action: none;
      user-select: none;
    }

    .divider:hover {
      background: #777;
    }

    /* Last child should not draw a divider on its outer edge */
    .layout-row > .layout-cell:last-child {
      border-right: none;
    }

    .layout-column > .layout-cell:last-child {
      border-bottom: none;
    }
  `;
  document.head.appendChild(style);
}
