// Nodevision/ApplicationSystem/public/panels/PanelModulePolicy.mjs
// Restrict panel module selection to application-owned paths and simple panel identifiers.

export function isPanelIdentifier(value) {
  return typeof value === 'string' && value.length <= 128 && /^[A-Za-z][A-Za-z0-9_-]*$/.test(value);
}

export function isTrustedPanelModulePath(value, base = globalThis.location?.href || 'http://nodevision.invalid/') {
  if (typeof value !== 'string' || !value || value.length > 1024) return false;
  try {
    const origin = new URL(base), url = new URL(value, origin);
    if (url.origin !== origin.origin || url.username || url.password || url.search || url.hash) return false;
    return /^\/(?:PanelInstances|panels)\/(?:[A-Za-z][A-Za-z0-9_-]*\/)*[A-Za-z][A-Za-z0-9_-]*\.mjs$/.test(url.pathname);
  } catch { return false; }
}
