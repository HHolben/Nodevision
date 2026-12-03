// Nodevision/ApplicationSystem/public/ToolbarCallbacks/file/saveFile/utils.mjs
// This file defines helper utilities for the saveFile toolbar callback in Nodevision. It resolves active file paths, saves content via the API, and notifies listeners after writes.

import { recordEditedFile } from "/RecentFiles.mjs";

const RASTER_EDITING_MODES = new Set([
  "PNGediting",
  "JPGediting",
  "JPEGediting",
  "GIFediting",
  "BMPediting",
  "WEBPediting",
]);

const RASTER_FILE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "bmp", "webp", "ico"]);

export function reportSaveFailure(path, error) {
  const detail = error?.code === 'PERSISTENCE_ISOLATION_UNAVAILABLE'
    ? 'The document save service is unavailable. Check the server and retry.'
    : (error?.message || 'The save could not be completed.');
  window.alert?.(`Could not save "${path}". ${detail}\n\nYour changes remain open; you can retry saving.`);
}

export function normalizeSavePath(pathValue) {
  return String(pathValue || "")
    .trim()
    .split(String.fromCharCode(92)).join("/")
    .split(/[?#]/)[0]
    .replace(/^\/+/, "")
    .replace(/^Notebook\//i, "");
}

export function sameSavePath(a, b) {
  return normalizeSavePath(a) === normalizeSavePath(b);
}


export function resolveFilePath(preferredPath) {
  return (
    preferredPath ||
    window.NodevisionState?.activeEditorFilePath ||
    window.currentActiveFilePath ||
    window.filePath ||
    window.selectedFilePath ||
    window.NodevisionState?.selectedFile ||
    null
  );
}

export async function saveViaApi(payload) {
  const normalize = (value) =>
    String(value || "")
      .trim()
      .replace(/\\/g, "/")
      .replace(/[?#].*$/, "");

  const isServerDataLoginBackground = (pathValue) => {
    const clean = normalize(pathValue).replace(/^\/+/, "");
    return clean === "ServerData/NotebookLoginBackground.svg";
  };

  const endpoint = isServerDataLoginBackground(payload?.path)
    ? "/api/serverData/save"
    : "/api/save";

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok || !data?.success) {
    const detail = data?.error || `${res.status} ${res.statusText}`;
    throw new Error(detail);
  }

  return data;
}

export async function saveRasterCanvas(filePath) {
  const canvas = window.rasterCanvas;
  if (!(canvas instanceof HTMLCanvasElement)) return false;
  const editor = window.__nvRasterEditorApi;
  editor?.prepareSave?.();
  const jpeg = /\.jpe?g$/i.test(String(filePath || '').replace(/[?#].*$/, ''));

  if (!jpeg && typeof window.saveRasterImage === "function") {
    if (window.saveRasterImage.length >= 2) {
      await window.saveRasterImage(canvas, filePath);
    } else {
      await window.saveRasterImage(filePath);
    }
    return true;
  }

  let source = canvas;
  if (jpeg) {
    source = document.createElement('canvas'); source.width = canvas.width; source.height = canvas.height;
    const context = source.getContext('2d'); context.fillStyle = editor?.getJpegBackground?.() || '#ffffff';
    context.fillRect(0, 0, source.width, source.height); context.drawImage(canvas, 0, 0);
  }
  const mimeType = jpeg ? 'image/jpeg' : 'image/png';
  const dataURL = source.toDataURL(mimeType);
  if (!dataURL.startsWith(`data:${mimeType};base64,`)) throw new Error(`Could not encode ${mimeType}`);
  const base64Data = dataURL.slice(dataURL.indexOf(',') + 1);
  await saveViaApi({
    path: filePath,
    content: base64Data,
    encoding: "base64",
    mimeType,
  });
  return true;
}

export function getFileExtension(pathValue = "") {
  const clean = String(pathValue || "").trim().replace(/[?#].*$/, "");
  const dot = clean.lastIndexOf(".");
  if (dot === -1) return "";
  return clean.slice(dot + 1).toLowerCase();
}

export function notifyFileSaved(path, editor = null) {
  try { recordEditedFile(path); } catch (error) { console.warn("[saveFile] File saved, but recent-files update failed:", error); }
  if (!path || typeof window === "undefined" || typeof window.dispatchEvent !== "function") return false;

  try { window.dispatchEvent(
    new CustomEvent("nodevision-file-saved", {
      detail: { filePath: path, editor },
    }),
  ); } catch (error) { console.warn("[saveFile] File saved, but completion notification failed:", error); }
  return true;
}

export function isRasterContext({ mode, fileExt, inWysiwygEditor } = {}) {
  const isRasterPath = RASTER_FILE_EXTENSIONS.has(fileExt);
  const isRasterMode = RASTER_EDITING_MODES.has(mode);
  const canSaveRasterCanvas =
    (isRasterMode || (isRasterPath && !inWysiwygEditor)) && !window.NodevisionState?.htmlImageEditingInline;
  return { canSaveRasterCanvas, isRasterMode, isRasterPath };
}
