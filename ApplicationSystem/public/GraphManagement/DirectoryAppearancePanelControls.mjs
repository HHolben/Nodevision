// Nodevision/ApplicationSystem/public/GraphManagement/DirectoryAppearancePanelControls.mjs
// Inline fill/outline controls for File Manager and Graph Manager directory selections.

import { ensureDirectoryAppearancePanelStyles } from './DirectoryAppearancePanelStyles.mjs';
import { createHexColorControl } from "/Controls/HexColorControl.mjs";
import {
  DIRECTORY_APPEARANCE_CHANGED_EVENT,
  normalizeDirectoryMetadataPath,
  normalizeHexColor,
  readDirectoryAppearance,
  saveDirectoryAppearance,
} from "/GraphManagement/DirectoryAppearanceClient.mjs";

const DEFAULT_FILL = "#E8D7B5";
const DEFAULT_OUTLINE = "#7A5C32";

function cleanSelectionEntries(entries = []) {
  return (Array.isArray(entries) ? entries : [])
    .map((entry) => ({
      path: normalizeDirectoryMetadataPath(entry?.path || ""),
      isDirectory: Boolean(entry?.isDirectory),
    }))
    .filter((entry) => entry.isDirectory);
}

function selectedDirectoryPath(owner = "") {
  const state = window.NodevisionState || {};
  const ownerName = String(owner || "").trim();
  const ownerMatches = !ownerName || !state.selectedFilesOwner || state.selectedFilesOwner === ownerName;
  const entries = ownerMatches ? cleanSelectionEntries(state.selectedFiles) : [];
  const primary = entries[entries.length - 1];
  if (primary) return primary.path;
  if (ownerMatches && state.selectedFileIsDirectory === true) {
    return normalizeDirectoryMetadataPath(state.selectedFile || window.selectedFilePath || "");
  }
  return null;
}

function setEnabled(mount, enabled) {
  mount.querySelectorAll("input, button").forEach((element) => {
    element.disabled = !enabled;
  });
}

function setStatus(mount, message = "", error = false) {
  const status = mount.querySelector("[data-directory-appearance-status]");
  if (!status) return;
  status.textContent = message;
  status.style.color = error ? "#b91c1c" : "";
}

export function mountDirectoryAppearanceControls(mount, { owner = "", title = "Directory Colors" } = {}) {
  if (!mount) return () => {};
  ensureDirectoryAppearancePanelStyles();
  mount.__nvDirectoryAppearancePanelCleanup?.();

  let currentPath = null;
  let currentAppearance = {};
  let selectionRevision = 0;
  let disposed = false;

  mount.innerHTML = "";
  mount.className = "nv-directory-appearance-panel-controls";

  const titleEl = document.createElement("strong");
  titleEl.textContent = title;
  const pathEl = document.createElement("span");
  pathEl.className = "nv-directory-appearance-panel-path";
  pathEl.textContent = "No directory selected";

  const reset = document.createElement("button");
  reset.type = "button";
  reset.textContent = "Reset";

  const status = document.createElement("span");
  status.dataset.directoryAppearanceStatus = "true";
  status.className = "nv-directory-appearance-panel-status";

  const fillControl = createHexColorControl({
    label: "Fill",
    fallback: DEFAULT_FILL,
    resetLabel: "Reset Fill",
    onCommit: (value) => commitColor("fillColor", value),
  });
  const outlineControl = createHexColorControl({
    label: "Outline",
    fallback: DEFAULT_OUTLINE,
    resetLabel: "Reset Outline",
    onCommit: (value) => commitColor("outlineColor", value),
  });

  mount.append(titleEl, pathEl, fillControl.element, outlineControl.element, reset, status);

  function sync() {
    pathEl.textContent = currentPath === "" ? "Notebook" : (currentPath || "No directory selected");
    fillControl.setValue(currentAppearance.fillColor || "");
    outlineControl.setValue(currentAppearance.outlineColor || "");
  }

  async function loadSelection() {
    if (disposed) return;
    const revision = ++selectionRevision;
    currentPath = selectedDirectoryPath(owner);
    if (currentPath === null) {
      currentAppearance = {};
      sync();
      setEnabled(mount, false);
      setStatus(mount, "Select a directory.");
      return;
    }
    setEnabled(mount, true);
    const appearance = await readDirectoryAppearance(currentPath);
    if (disposed || revision !== selectionRevision) return;
    currentAppearance = appearance;
    sync();
    setStatus(mount, "Ready.");
  }

  async function commit(nextAppearance) {
    if (currentPath === null || disposed) return;
    const path = currentPath;
    const revision = selectionRevision;
    const current = () => !disposed && currentPath === path && selectionRevision === revision;
    try {
      setEnabled(mount, false);
      setStatus(mount, "Saving...");
      const appearance = await saveDirectoryAppearance(path, nextAppearance);
      if (!current()) return;
      currentAppearance = appearance;
      sync();
      setStatus(mount, "Saved.");
    } catch (err) {
      if (current()) setStatus(mount, err?.message || "Save failed.", true);
    } finally {
      if (current()) setEnabled(mount, true);
    }
  }

  async function commitColor(key, value) {
    if (disposed) return;
    const normalized = normalizeHexColor(value);
    if (String(value || "").trim() && !normalized) {
      setStatus(mount, "Invalid color.", true);
      return;
    }
    const next = { ...currentAppearance };
    if (normalized) next[key] = normalized;
    else delete next[key];
    await commit(next);
  }

  const onSelectionChanged = () => {
    const pending = loadSelection();
    const revision = selectionRevision;
    pending.catch((err) => { if (!disposed && revision === selectionRevision) setStatus(mount, err?.message || "Load failed.", true); });
  };
  const onAppearanceChanged = (event) => {
    const changedPath = normalizeDirectoryMetadataPath(event?.detail?.path || "");
    if (currentPath !== null && changedPath === currentPath) onSelectionChanged();
  };
  const onReset = () => commit({});
  reset.addEventListener("click", onReset);
  window.addEventListener("nodevision-file-selection-set-changed", onSelectionChanged);
  window.addEventListener(DIRECTORY_APPEARANCE_CHANGED_EVENT, onAppearanceChanged);

  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    selectionRevision++;
    reset.removeEventListener("click", onReset);
    window.removeEventListener("nodevision-file-selection-set-changed", onSelectionChanged);
    window.removeEventListener(DIRECTORY_APPEARANCE_CHANGED_EVENT, onAppearanceChanged);
    if (mount.__nvDirectoryAppearancePanelCleanup === cleanup) mount.__nvDirectoryAppearancePanelCleanup = null;
  };
  mount.__nvDirectoryAppearancePanelCleanup = cleanup;

  onSelectionChanged();
  return cleanup;
}
