// Nodevision/ApplicationSystem/public/DeviceManagement/PrincipalAuthority.mjs
// This module issues opaque, application-owned session and principal handles and invalidates their authority on disposal.

export function createPrincipalAuthority(onInvalidate) {
  const sessions = new WeakMap(), principals = new WeakMap();
  const live = new Set();
  let sequence = 0, disposed = false;
  function createSession(label) {
    if (disposed) throw new Error('principal authority disposed');
    if (typeof label !== 'string' || !label.trim()) throw new TypeError('session label required');
    const handle = Object.freeze({});
    const record = { id: `session-${++sequence}`, active: true, principals: new Set() };
    sessions.set(handle, record); live.add(record);
    return handle;
  }
  function createPrincipal(session, label) {
    const owner = sessions.get(session);
    if (disposed || !owner?.active) throw new Error('invalid session handle');
    if (typeof label !== 'string' || !label.trim()) throw new TypeError('principal label required');
    const handle = Object.freeze({});
    const record = { id: `principal-${++sequence}`, sessionId: owner.id, label, active: true, owner };
    principals.set(handle, record); owner.principals.add(record);
    return handle;
  }
  function resolve(handle) {
    const record = principals.get(handle);
    if (disposed || !record?.active || !record.owner.active) throw new Error('invalid principal handle');
    return record;
  }
  function disposePrincipal(handle) {
    const record = principals.get(handle);
    if (!record?.active) return;
    record.active = false; record.owner.principals.delete(record);
    onInvalidate(record.id, 'principal-disposed');
  }
  function disposeSession(handle) {
    const session = sessions.get(handle);
    if (!session?.active) return;
    session.active = false;
    for (const principal of session.principals) { principal.active = false; onInvalidate(principal.id, 'session-ended'); }
    session.principals.clear(); live.delete(session);
  }
  function dispose() {
    if (disposed) return;
    for (const session of live) {
      session.active = false;
      for (const principal of session.principals) { principal.active = false; onInvalidate(principal.id, 'session-ended'); }
      session.principals.clear();
    }
    live.clear(); disposed = true;
  }
  return { createSession, createPrincipal, resolve, disposePrincipal, disposeSession, dispose };
}
