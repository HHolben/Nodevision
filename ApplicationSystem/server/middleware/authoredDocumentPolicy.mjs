// Nodevision/ApplicationSystem/server/middleware/authoredDocumentPolicy.mjs
// This module confines directly served authored documents without changing their bytes or passive resource types.

import path from 'node:path';

export function authoredDocumentSandbox(mediaType) {
  const type = String(mediaType || '').split(';', 1)[0].trim().toLowerCase();
  if (type === 'image/svg+xml') return 'sandbox allow-same-origin';
  if (type === 'text/html' || type === 'text/xml' || type === 'application/xml' || type.endsWith('+xml')) return 'sandbox allow-scripts';
  return null;
}

function servedMediaType(res, filePath) {
  // Use Express's own MIME mapping without changing the eventual response type.
  const previous = res.getHeader('Content-Type');
  if (previous !== undefined) return String(previous).split(';', 1)[0].trim().toLowerCase();
  try {
    res.type(path.basename(filePath));
    return String(res.getHeader('Content-Type') || '').split(';', 1)[0].toLowerCase();
  } finally {
    res.removeHeader('Content-Type');
  }
}

export function applyAuthoredDocumentPolicy(res, filePath) {
  const policy = authoredDocumentSandbox(servedMediaType(res, filePath));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!policy) return;
  // Separate policies intersect, including restrictions supplied by other layers.
  res.appendHeader('Content-Security-Policy', policy);
  res.setHeader('Cache-Control', 'private, no-store');
}
