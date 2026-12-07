// Resolve an authored URL once, retaining literal filename characters in the resulting Notebook path.
import { normalizeNotebookFilesystemPath, toNotebookAssetUrl } from '/utils/notebookPath.mjs';

export function resolveViewerHref(href, sourcePath, origin) {
  const raw = String(href || '').trim();
  const source = normalizeNotebookFilesystemPath(sourcePath);
  if (!raw || !source || raw.startsWith('//') || /[\u0000-\u001f\\]/.test(raw)) return null;
  if (/^[a-z][a-z\d+.-]*:/i.test(raw) && !/^https?:/i.test(raw)) return null;
  try {
    const base = new URL(toNotebookAssetUrl(source), origin);
    const input = /^(?:notebook|php)\//i.test(raw) ? '/' + raw : raw;
    const url = new URL(input, base);
    if (url.origin !== base.origin || !/^\/(?:Notebook|php)\//i.test(url.pathname)) return null;
    const encoded = url.pathname.replace(/^\/(?:Notebook|php)\//i, '');
    const parts = encoded.split('/').filter(Boolean).map(part => decodeURIComponent(part));
    if (parts.some(part => /[\/\\\0]/.test(part) || /%(?:2e|2f|5c|00)/i.test(part) || part === '.' || part === '..')) return null;
    const path = normalizeNotebookFilesystemPath(parts.join('/'));
    if (!path) return null;
    const hash = url.hash ? decodeURIComponent(url.hash.slice(1)) : '';
    return { path, hash, isDirectory: url.pathname.endsWith('/'), isSameDocumentAnchor: path === source && Boolean(hash) };
  } catch { return null; }
}
