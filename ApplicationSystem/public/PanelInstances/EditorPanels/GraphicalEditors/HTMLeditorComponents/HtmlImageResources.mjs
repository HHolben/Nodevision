// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlImageResources.mjs
// Acquire and release image-only Notebook capabilities for one document presentation.

import { normalizeNotebookFilePath, toNotebookAssetUrl } from '../../../../utils/notebookPath.mjs';
import { mapImageSrcset } from './HtmlImageReferences.mjs';
import { notebookDocumentReference } from '../../../../Resources/DocumentResourceReference.mjs';

export const notebookImageReference = notebookDocumentReference;

function externalImageReference(reference, documentPath, origin, baseUrl) {
  const value = String(reference || '').trim();
  if (!value || value.startsWith('#') || /^data:/i.test(value)) return null;
  try {
    const current = new URL(origin);
    const base = baseUrl || new URL(toNotebookAssetUrl(normalizeNotebookFilePath(documentPath)), origin).href;
    const url = new URL(value, base), host = url.hostname.toLowerCase();
    // The server additionally resolves and pins only public addresses for every redirect.
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || host === current.hostname.toLowerCase() ||
        !host.includes('.') || /(?:^|\.)(?:localhost|local|internal)$/.test(host) || /^[\d.]+$/.test(host) || host.includes(':') || url.port) return null;
    return url;
  } catch { return null; }
}

export function createHtmlImageResources(documentPath, { request = fetch, origin = globalThis.location?.origin, baseUrl = null } = {}) {
  const controller = new AbortController(), groups = new Set(), urls = new Map();
  let disposed = false, renewalTimer;
  function target(reference) {
    const local = notebookImageReference(reference, documentPath, origin, baseUrl);
    if (local) return local;
    const external = externalImageReference(reference, documentPath, origin, baseUrl);
    if (!external) return null;
    const suffix = external.hash; external.hash = '';
    return { path: external.href, suffix };
  }
  async function release(group) {
    try { await request(`/api/html-image-tickets/${encodeURIComponent(group)}`, { method: 'DELETE', credentials: 'same-origin', keepalive: true }); } catch {}
  }
  function scheduleRenewal() {
    if (disposed || renewalTimer || !groups.size) return;
    renewalTimer = setTimeout(() => { renewalTimer = null; void renew().finally(scheduleRenewal); }, 15 * 60 * 1000);
    renewalTimer?.unref?.();
  }
  async function renew() {
    if (disposed) return;
    await Promise.all([...groups].map(async group => {
      try { await request(`/api/html-image-tickets/${encodeURIComponent(group)}/renew`, { method: 'POST', credentials: 'same-origin', signal: controller.signal }); } catch {}
    }));
  }
  async function prepare(references) {
    if (disposed) throw new Error('Image resources are disposed.');
    const paths = [...new Set(references.map(value => target(value)?.path).filter(path => path && !urls.get(path)))];
    for (let index = 0; index < paths.length; index += 256) {
      const chunk = paths.slice(index, index + 256);
      const response = await request('/api/html-image-tickets', { method: 'POST', credentials: 'same-origin', signal: controller.signal,
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paths: chunk }) });
      if (!response.ok) throw new Error(`Image authorization failed (HTTP ${response.status}).`);
      const data = await response.json();
      if (typeof data.group !== 'string' || !Array.isArray(data.urls) || data.urls.length !== chunk.length) throw new Error('Invalid image authorization response.');
      if (disposed) { void release(data.group); throw new Error('Image resources are disposed.'); }
      groups.add(data.group);
      scheduleRenewal();
      chunk.forEach((path, i) => urls.set(path, typeof data.urls[i] === 'string' && /^\/api\/html-image-content\/[A-Za-z0-9_-]+$/.test(data.urls[i]) ? data.urls[i] : null));
    }
  }
  function resolve(reference) {
    const image = target(reference);
    if (!image) return null;
    const url = urls.get(image.path);
    return url ? new URL(url, origin).href + image.suffix : null;
  }
  function display(reference) {
    const value = String(reference || '').trim();
    if (value.length <= 8 * 1024 * 1024 && /^data:image\/(?:png|jpe?g|gif|webp|svg\+xml)(?:;charset=[a-z0-9._-]+)?(?:;base64)?,/i.test(value)) return value;
    return resolve(value);
  }
  function resolveSrcset(value) { return mapImageSrcset(value, reference => display(reference) || 'data:,'); }
  return Object.freeze({ prepare, resolve, resolveSrcset, renew,
    display,
    dispose() { if (disposed) return; disposed = true; clearTimeout(renewalTimer); controller.abort(); urls.clear(); for (const group of groups) void release(group); groups.clear(); } });
}

export function collectHtmlImageReferences(root) {
  if (!root) return [];
  const pending = [root], references = [];
  while (pending.length) {
    const node = pending.pop();
    if (node.nodeType === 1 && (node.localName === 'img' || (node.localName === 'source' && node.parentNode?.localName === 'picture'))) {
      if (node.localName === 'img' && node.getAttribute('src')) references.push(node.getAttribute('src'));
      const srcset = node.getAttribute('srcset');
      if (srcset) mapImageSrcset(srcset, value => { references.push(value); return value; });
    }
    for (const child of node.childNodes || []) pending.push(child);
  }
  return references;
}

export function htmlImageDocumentBase(head, documentPath, origin = globalThis.location?.origin) {
  try {
    const documentUrl = new URL(toNotebookAssetUrl(normalizeNotebookFilePath(documentPath)), origin);
    const base = head?.childNodes?.find(node => node.localName === 'base' && node.getAttribute('href') !== null);
    return base ? new URL(base.getAttribute('href'), documentUrl).href : documentUrl.href;
  } catch { return null; }
}
