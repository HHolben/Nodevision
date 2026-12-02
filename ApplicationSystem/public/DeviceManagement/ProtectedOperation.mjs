// Nodevision/ApplicationSystem/public/DeviceManagement/ProtectedOperation.mjs
// This module gates trusted mock or future operations and discards results if authorization changes while they are pending.

export async function runProtectedOperation(manager, principal, operation, parameters, callback) {
  if (typeof callback !== 'function') throw new TypeError('trusted operation callback required');
  const authorization = manager.authorize(principal, operation, parameters);
  if (authorization.status !== 'granted') return authorization;
  const value = await callback();
  if (!manager.isCurrent(authorization)) return { status: 'invalidated' };
  return { status: 'completed', value };
}
