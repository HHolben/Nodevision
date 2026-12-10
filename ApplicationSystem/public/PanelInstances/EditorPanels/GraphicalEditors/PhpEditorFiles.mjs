// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/PhpEditorFiles.mjs
// This module shares notebook paths, text persistence and legacy save hooks for the PHP editor.


export const NOTEBOOK_PREFIX = "/Notebook/";

export function normalizePath(filePath = "") {
  const text = String(filePath || "").replace(/\\/g, "/").replace(/^\/+/, "");
  if (text.startsWith("Notebook/")) return text.slice("Notebook/".length);
  return text;
}

export function toNotebookUrl(filePath = "") {
  return `${NOTEBOOK_PREFIX}${normalizePath(filePath)}`;
}

export function notebookDir(filePath = "") {
  const cleaned = normalizePath(filePath);
  const idx = cleaned.lastIndexOf("/");
  if (idx === -1) return "";
  return cleaned.slice(0, idx);
}

export function buildNotebookBaseHref(filePath = "") {
  const dir = notebookDir(filePath);
  const segments = (dir || "")
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment));
  const pathSegment = segments.length ? `${segments.join("/")}/` : "";
  return `${NOTEBOOK_PREFIX}${pathSegment}`;
}
