// Nodevision/ApplicationSystem/Instrumentation/handoff/WorkspaceHandoff.mjs
// This module exposes local proposal and released-result operations to the workspace.
import { readRootControlledFile } from '../deployment/PhysicalTrustedFiles.mjs';
import { parsePhysicalDeploymentPolicy } from '../deployment/PhysicalDeploymentGate.mjs';
import { createHandoffQueue } from './HandoffQueue.mjs';
import { listenHandoff } from './HandoffSocket.mjs';

// Refreshing permits a policy to be installed, removed or corrected while the
// workspace is running. It never grants authority to the workspace process.
export async function createWorkspaceHandoffManager({ uid, readPolicy, listen, intervalMs = 3000 } = {}) {
  if (!Number.isSafeInteger(uid) || uid < 1 || typeof readPolicy !== 'function' || typeof listen !== 'function' || !Number.isSafeInteger(intervalMs) || intervalMs < 100) throw TypeError('Invalid workspace handoff configuration.');
  let queue, listener, policyBytes, state = 'starting', stopped = false, pending;
  async function reset() {
    const previous = listener, oldQueue = queue; listener = null; queue = null; policyBytes = null;
    oldQueue?.dispose(); if (previous) await previous.close();
  }
  async function update() {
    if (stopped) return;
    let bytes, policy;
    try { bytes = await readPolicy(); policy = parsePhysicalDeploymentPolicy(bytes); }
    catch (error) { await reset(); state = error?.code === 'ENOENT' ? 'not-configured' : 'invalid-policy'; return; }
    if (policy.ordinaryUid !== uid) { await reset(); state = 'wrong-workspace-identity'; return; }
    if (listener && policyBytes?.equals(bytes)) return;
    await reset(); if (stopped) return;
    const next = createHandoffQueue();
    try {
      const started = await listen({ queue: next, ordinaryUid: uid, protectedUid: policy.protectedUid });
      if (stopped) { next.dispose(); await started.close(); return; }
      queue = next; listener = started; policyBytes = Buffer.from(bytes); state = 'waiting-for-companion';
    } catch { next.dispose(); state = 'listener-unavailable'; }
  }
  function refresh() { if (!pending) pending = update().finally(() => { pending = null; }); return pending; }
  await refresh();
  const timer = setInterval(() => { void refresh(); }, intervalMs); timer.unref?.();
  return Object.freeze({
    get queue() { return queue; },
    status() { const available = queue?.available() === true; return { available, state: available ? 'companion-connected' : state }; },
    async close() { if (stopped) return; stopped = true; clearInterval(timer); await pending; await reset(); }
  });
}

export async function startWorkspaceHandoff() {
  if (process.platform !== 'linux' || process.getuid?.() < 1) return null;
  return createWorkspaceHandoffManager({ uid: process.getuid(), readPolicy: () => readRootControlledFile('/etc/nodevision-instrumentation/microphone-policy.json', 16384), listen: listenHandoff });
}

// This API proposes work and reads a released result; it cannot grant device
// access, choose native operations or communicate with the protected socket.
export function registerWorkspaceHandoffRoutes(app, handoff) {
  const guard = (req, res, next) => {
    const address = req.socket.remoteAddress, local = address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
    const origin = req.get('origin'), host = req.get('host');
    if (!req.identity || !local || !/^(?:127\.0\.0\.1|localhost|\[::1\])(?::[0-9]{1,5})?$/i.test(host || '') || (origin && origin !== `${req.protocol}://${host}`) || (req.get('sec-fetch-site') && !['same-origin', 'none'].includes(req.get('sec-fetch-site')))) return res.status(403).json({ error: 'Local workspace access required.' });
    res.set('Cache-Control', 'no-store'); next();
  };
  const route = action => (req, res) => { try { const queue = handoff?.queue; if (!queue) throw Error('Protected instrumentation handoff is unavailable.'); res.json(action(req, queue) ?? { ok: true }); } catch (error) { res.status(409).json({ error: String(error?.message || 'Recording handoff unavailable.').slice(0, 256) }); } };
  const base = '/api/instrumentation/handoff';
  app.get(`${base}/status`, guard, (_req, res) => res.json(handoff?.status?.() || { available: handoff?.queue?.available() === true, state: handoff?.queue?.available() ? 'companion-connected' : 'not-configured' }));
  app.post(`${base}/requests`, guard, route((req, queue) => queue.submit(req.body)));
  app.get(`${base}/requests/:id`, guard, route((req, queue) => queue.status(req.params.id)));
  app.post(`${base}/requests/:id/cancel`, guard, route((req, queue) => queue.cancel(req.params.id)));
  app.post(`${base}/requests/:id/stop`, guard, route((req, queue) => queue.stop(req.params.id)));
  app.post(`${base}/requests/:id/result`, guard, route((req, queue) => queue.open(req.params.id)));
  app.get(`${base}/requests/:id/result/:offset/:frames`, guard, route((req, queue) => queue.read(req.params.id, Number(req.params.offset), Number(req.params.frames))));
}
