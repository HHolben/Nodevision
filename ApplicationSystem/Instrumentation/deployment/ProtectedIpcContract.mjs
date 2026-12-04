// Nodevision/ApplicationSystem/Instrumentation/deployment/ProtectedIpcContract.mjs
// This inert status-only contract does not create a socket or authorize any caller.

const states = new Set(['disabled', 'unavailable', 'pending']);
function idOk(id) { return typeof id === 'string' && /^[a-f0-9]{32}$/.test(id); }
function exactKeys(value, keys) { return value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key)); }
export function parseProtectedStatusRequest(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 1 || bytes.length > 4096) throw TypeError('Invalid protected request size.');
  let value; try { value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch { throw TypeError('Invalid protected request encoding.'); }
  if (!exactKeys(value, ['version', 'id', 'operation']) || value.version !== 1 || !idOk(value.id) || value.operation !== 'status') throw TypeError('Unsupported protected operation.');
  return Object.freeze({ version: 1, id: value.id, operation: 'status' });
}
export function encodeProtectedStatusResponse({ id, physical } = {}) {
  if (!idOk(id) || !states.has(physical)) throw TypeError('Invalid protected status response.');
  return new TextEncoder().encode(JSON.stringify({ version: 1, id, physical }));
}
