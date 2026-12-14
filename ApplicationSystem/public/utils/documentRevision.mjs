// Nodevision/ApplicationSystem/public/utils/documentRevision.mjs
// This module identifies the exact bytes loaded by an editor and submits conditional document saves. It leaves editor state untouched when the server reports a conflict.
import { confirmWorkspace, promptWorkspace } from '../ui/modals/WorkspaceDialog.mjs';

// Digest the original response bytes, including byte-order marks and binary data.
export async function documentRevision(bytes) {
  if (!globalThis.crypto?.subtle) {
    const input = new Uint8Array(bytes), chunks = [];
    for (let index = 0; index < input.length; index += 4096) chunks.push(String.fromCharCode(...input.subarray(index, index + 4096)));
    const response = await fetch('/api/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: '.nodevision-revision-probe', revisionBytes: btoa(chunks.join('')) }) });
    const result = await response.json().catch(() => null);
    if (!response.ok || !/^[a-f0-9]{64}$/.test(result?.revision || '')) throw Error('Document revision checking is unavailable; reconnect before saving.');
    return result.revision;
  }
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
}

export function sameDocumentPath(a, b) {
  const normalize = value => String(value || '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/^Notebook\//i, '');
  return normalize(a) === normalize(b);
}

// A rejected conditional write never alters the caller's editor or revision.
export async function saveDocumentRevision(payload, expectedSha256, { request = fetch, onTooLarge, onReload, canInteract = () => true } = {}) {
  if (expectedSha256 === undefined) throw Error('The loaded file revision is unavailable; reopen the document before saving.');
  if (expectedSha256 !== null && (typeof expectedSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(expectedSha256))) throw Error('The loaded file revision is invalid; reopen the document before saving.');
  const response = await request('/api/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, expectedSha256 }) });
  const result = await response.json().catch(() => null);
  if (response.status === 413 && onTooLarge) { onTooLarge(result); return { notSaved: true }; }
  if (!response.ok || !result?.success) {
    if (result?.code === 'REVISION_CONFLICT' && !canInteract()) return { notSaved:true };
    if (result?.code === 'REVISION_CONFLICT' && await confirmWorkspace('This file changed on disk. Your edits are still open. Save them as a new file?')) {
      if (!canInteract()) return { notSaved: true };
      const copyPath = await promptWorkspace('Choose a new Notebook path for your unsaved copy:');
      if (!canInteract()) return { notSaved: true };
      if (copyPath && !sameDocumentPath(copyPath, payload.path)) {
        const copy = { ...payload, path: copyPath };
        delete copy.sourcePath;
        const saved = await saveDocumentRevision(copy, null, { request, onTooLarge, canInteract });
        if (saved.notSaved) return saved;
        return { success: true, savedCopy: saved.savedCopy || copyPath };
      }
    }
    if (result?.code === 'REVISION_CONFLICT') {
      if (!canInteract()) return { notSaved: true };
      const current = await fetch(`/api/fileCodeContent?path=${encodeURIComponent(payload.path)}`, { cache: 'no-store' });
      const disk = current.status === 404 ? null : await current.json().catch(() => null);
      if (!canInteract()) return { notSaved:true };
      if ((current.ok && /^[a-f0-9]{64}$/.test(disk?.revision || '')) || current.status === 404) {
        if (current.ok && onReload && await confirmWorkspace('Reload the disk version and discard the unsaved changes in this editor?')) {
          if (!canInteract()) return { notSaved: true };
          await onReload(disk);
          return { reloaded: true };
        }
        const question = current.status === 404
          ? 'The file was deleted. Recreate it with your edits?'
          : 'Replace the current disk version with your edits? The current version will be backed up.';
        if (!canInteract()) return { notSaved: true };
        if (await confirmWorkspace(question)) {
          if (!canInteract()) return { notSaved: true };
          return saveDocumentRevision(payload, disk?.revision ?? null, { request, onTooLarge, onReload, canInteract });
        }
      }
    }
    const message = result?.code === 'REVISION_CONFLICT'
      ? 'This file changed on disk. Your edits are still open; save a copy or reload after preserving them.'
      : result?.error || `Save failed (HTTP ${response.status}).`;
    throw Object.assign(Error(message), { code: result?.code });
  }
  return result;
}
