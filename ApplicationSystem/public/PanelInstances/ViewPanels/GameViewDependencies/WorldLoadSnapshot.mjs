// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldLoadSnapshot.mjs
// This module associates an in-memory world definition with the matching persisted HTML snapshot without adding persistence metadata to the published document.

import { documentRevision } from '/utils/documentRevision.mjs';

const snapshots = new WeakMap();

// A definition may own a revision only when its source HTML matches the server snapshot.
export function associateWorldSnapshot(definition, path, html, response) {
  if (!definition || typeof definition !== 'object') return definition;
  snapshots.delete(definition);
  if (response?.sourceHtml === html && /^[a-f0-9]{64}$/.test(response?.revision || '')) {
    snapshots.set(definition, { path, revision: response.revision, sourceHtml: html });
  }
  return definition;
}

// Draft source HTML supports explicit create or replacement without inventing a revision.
export function associateUnverifiedWorldDraft(definition, path, html) {
  if (definition && typeof definition === 'object' && typeof html === 'string') {
    snapshots.set(definition, { path, sourceHtml: html, unverifiedDraft: true });
  }
  return definition;
}

export function worldSnapshotFor(definition) {
  return definition && typeof definition === 'object' ? snapshots.get(definition) || null : null;
}

// A separately authorized read is usable only when it matches the definition's byte revision.
export async function readMatchingWorldSnapshot(path, revision) {
  if (!/^[a-f0-9]{64}$/.test(revision || '')) return null;
  const relative = String(path || '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/^Notebook\//i, '');
  try {
    const response = await fetch('/Notebook/' + relative.split('/').map(encodeURIComponent).join('/'), { cache: 'no-store' });
    if (!response.ok) return null;
    const bytes = await response.arrayBuffer();
    if (await documentRevision(bytes) !== revision) return null;
    return { path, revision, sourceHtml: new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes) };
  } catch { return null; }
}
