// Nodevision/ApplicationSystem/public/panels/toolbarWidgets.mjs
// This module loads custom toolbar widgets and disposes their registered cleanup hooks when a toolbar is replaced. It caches widget modules while preventing delayed imports from mounting into discarded hosts.

import { isRegisteredToolbarWidget } from './ToolbarWidgetRegistry.mjs';

const toolbarScriptModuleCache = new Map();

// Resolve and mount optional widgets without allowing stale hosts to regain listeners.
export function resolveToolbarScriptPath(scriptPath) {
  if (typeof scriptPath !== 'string' || scriptPath.length > 160) return null;
  const clean = scriptPath.replace(/^(?:\.\/|\/ToolbarJSONfiles\/)/, '');
  if (!/^[A-Za-z][A-Za-z0-9_-]*\.(?:mjs|js)$/.test(clean)) return null;
  if (!isRegisteredToolbarWidget(clean)) return null;
  return `/ToolbarJSONfiles/${clean}`;
}

export async function attachToolbarScript(item, hostElement) {
  const modulePath = resolveToolbarScriptPath(item?.script);
  if (!modulePath) return;

  try {
    let mod = toolbarScriptModuleCache.get(modulePath);
    if (!mod) {
      mod = await import(modulePath);
      toolbarScriptModuleCache.set(modulePath, mod);
    }

    if (!hostElement.__nvToolbarDiscarded && mod && typeof mod.initToolbarWidget === "function") {
      await mod.initToolbarWidget(hostElement, item);
    }
  } catch (err) {
    console.warn("Failed to load toolbar script:", modulePath, err);
  }
}

export function cleanupToolbarWidgets(toolbar) {
  for (const child of toolbar?.children || []) {
    child.__nvToolbarDiscarded = true;
    for (const key of ['__nvCleanupCursorFamilyWidget', '__nvCleanupSvgDrawingAssistWidget', '__nvCleanupLiveFileViewerToggle', '__nvDirectoryAppearanceCleanup', '__nvCleanupRasterTransformWidget', '__nvCleanupWavRecordWidget', '__nvCleanupWavPlayWidget']) {
      const cleanup = child[key];
      if (typeof cleanup !== "function") continue;
      delete child[key];
      try { cleanup(); } catch (error) { console.warn("Toolbar widget cleanup failed:", error); }
    }
  }
}

export const cleanupMainToolbarWidgets = cleanupToolbarWidgets;



