// Nodevision/ApplicationSystem/server/middleware/svgDocumentPolicy.mjs
// This module adds a no-script sandbox to served SVG documents while preserving same-origin DOM inspection by trusted viewers.

import path from 'node:path';

export function applySvgDocumentPolicy(res, filePath) {
  if (!['.svg', '.svgz'].includes(path.extname(filePath).toLowerCase())) return;
  // Separate CSP headers intersect; never replace a policy supplied by another layer.
  res.appendHeader('Content-Security-Policy', 'sandbox allow-same-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}
