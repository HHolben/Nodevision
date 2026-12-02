// Nodevision/ApplicationSystem/public/Resources/DocumentResourceReference.mjs
// Resolve an authored URL to an authorized-candidate Notebook path without changing the source.

import { normalizeNotebookFilePath, toNotebookAssetUrl } from '../utils/notebookPath.mjs';

export function notebookDocumentReference(reference, documentPath, origin = globalThis.location?.origin, baseUrl = null) {
  const value = String(reference || '').trim();
  if (!value || value.startsWith('#') || /^data:/i.test(value)) return null;
  try {
    const base = baseUrl || new URL(toNotebookAssetUrl(normalizeNotebookFilePath(documentPath)), origin).href;
    const url = new URL(value, base);
    if (url.origin !== origin || !url.pathname.startsWith('/Notebook/')) return null;
    const path = normalizeNotebookFilePath(url.pathname);
    return path ? { path, suffix: url.search + url.hash } : null;
  } catch { return null; }
}
