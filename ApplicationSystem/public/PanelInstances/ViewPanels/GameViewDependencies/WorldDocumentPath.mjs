// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldDocumentPath.mjs
// This module normalizes Game View world document references to Notebook-relative paths.

export function normalizeWorldPath(filePath) {
  if (!filePath) return "";
  const normalized = filePath.replace(/\\/g, "/");
  const notebookMarker = "/Notebook/";
  const idx = normalized.indexOf(notebookMarker);
  if (idx !== -1) return normalized.slice(idx + notebookMarker.length);
  const withoutLeading = normalized.replace(/^\/+/, "");
  if (withoutLeading.startsWith("./")) {
    return withoutLeading.slice(2);
  }
  if (withoutLeading.startsWith("Notebook/")) {
    return withoutLeading.slice("Notebook/".length);
  }
  return withoutLeading;
}

