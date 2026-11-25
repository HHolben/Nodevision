// Nodevision/ApplicationSystem/public/panels/toolbarFileContext.mjs
// This module resolves the active toolbar file and tests which file actions apply. It normalizes paths from editor, viewer, and file manager state.

// Resolve toolbar presentation and context using the supplied item or active state.
export function normalizeToolbarFilePath(value) {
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

export function resolveToolbarActiveFilePath(state = window.NodevisionState || {}) {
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

export function isToolbarActiveFileIno(state = window.NodevisionState || {}, resolvedPath = resolveToolbarActiveFilePath(state)) {
  return resolvedPath.toLowerCase().endsWith(".ino");
}

export function isToolbarActiveFileHtml(state = window.NodevisionState || {}, resolvedPath = resolveToolbarActiveFilePath(state)) {
  return new Set(["html", "htm", "xhtml"]).has((resolvedPath.split(".").pop() || "").toLowerCase());
}

export function isToolbarActiveFilePdf(state = window.NodevisionState || {}, resolvedPath = resolveToolbarActiveFilePath(state)) {
  return (resolvedPath.split(".").pop() || "").toLowerCase() === "pdf";
}

export function isToolbarActiveFileCsv(state = window.NodevisionState || {}, resolvedPath = resolveToolbarActiveFilePath(state)) {
  return new Set(["csv", "tsv"]).has((resolvedPath.split(".").pop() || "").toLowerCase());
}

export function isToolbarActiveFileDirectory(state = window.NodevisionState || {}, resolvedPath = resolveToolbarActiveFilePath(state)) {
  const activePath = normalizeToolbarFilePath(resolvedPath);
  if (!activePath) return false;
  const fileManagerItems = document.querySelectorAll("#file-list a.file, #file-list a.folder");
  for (const item of fileManagerItems) {
    if (normalizeToolbarFilePath(item?.dataset?.fullPath) === activePath && item?.dataset?.isDirectory === "true") return true;
  }
  return false;
}

export function canToolbarActiveFileConvertToEpub(state = window.NodevisionState || {}, resolvedPath = resolveToolbarActiveFilePath(state)) {
  return isToolbarActiveFileHtml(state, resolvedPath) || isToolbarActiveFileDirectory(state, resolvedPath);
}

export function isToolbarActiveFilePatternExportable(pathValue = "") {
  const activePath = normalizeToolbarFilePath(pathValue || resolveToolbarActiveFilePath());
  const ext = (activePath.split(".").pop() || "").toLowerCase();
  return ext === "stl" || ext === "scad";
}
