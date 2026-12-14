// Nodevision/ApplicationSystem/Instrumentation/browser-microphone/BrowserMicrophoneSessions.mjs
// This module binds isolated browser microphone windows to authenticated workspace sessions.
import { randomBytes } from 'node:crypto';
import { createHandoffQueue } from '../handoff/HandoffQueue.mjs';
import { startBrowserMicrophoneOrigin } from '../BrowserMicrophoneOrigin.mjs';

export function createBrowserMicrophoneSessions({ startOrigin = startBrowserMicrophoneOrigin, now = Date.now } = {}) {
  const sessions = new Map(); let disposed = false;
  // Review involves human permission prompts and focus switches. Capture still
  // has the queue's shorter 15-second workspace heartbeat and bounded duration.
  const surfaceIdleMs = 60000, workspaceIdleMs = 180000, reviewIdleMs = 120000;
  const close = async item => { if (!item || item.closed) return; item.closed = true; sessions.delete(item.id); item.queue.disconnect(item.owner); item.queue.dispose(); await item.origin?.close(); };
  const timer = setInterval(() => { for (const item of sessions.values()) {
    if (item.surfaceSeen && !item.lostAt && now() - item.surfaceSeen > surfaceIdleMs) { item.ready = false; item.lostAt = now(); item.queue.disconnect(item.owner); }
    // Keep a live, heartbeating surface usable for a new recording. Individual
    // requests retain their own bounded lifetime in the handoff queue.
    if (now() - item.lastSeen > workspaceIdleMs || !item.surfaceSeen && now() - item.created > surfaceIdleMs || item.lostAt && now() - item.lostAt > 30000) void close(item);
  } }, 2000); timer.unref?.();
  function lookup(id, credential) {
    const item = sessions.get(id);
    if (!item || item.closed || typeof credential !== 'string' || item.credential !== credential) throw Error('Microphone session unavailable.');
    return item;
  }
  return Object.freeze({
    async create(credential, label, { frameAncestor } = {}) {
      if (disposed || typeof credential !== 'string' || !credential || typeof label !== 'string' || !label.trim() || label.length > 512 || /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(label) || sessions.size >= 16) throw Error('Invalid microphone session.');
      const item = { id: randomBytes(24).toString('hex'), credential, label, owner: {}, queue: createHandoffQueue({ now, reviewIdleMs, companionIdleMs: surfaceIdleMs }), cleanup: new Map(), created: now(), lastSeen: now(), surfaceSeen: 0, ready: false, closed: false };
      item.queue.connect(item.owner); sessions.set(item.id, item);
      const companion = body => {
        if (item.closed || item.lostAt || !body || typeof body !== 'object' || Array.isArray(body)) throw Error('Microphone session unavailable.');
        item.surfaceSeen = now(); const q = item.queue, peer = item.owner, id = body.id;
        switch (body.action) {
          case 'poll': {
            item.ready = body.ready === true;
            item.selectedLabel = item.ready && typeof body.label === 'string' && body.label.length <= 512 && !/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(body.label) ? body.label : '';
            item.outputChannels = item.ready && [1, 2].includes(body.outputChannels) ? body.outputChannels : null;
            if (item.ready && (!item.selectedLabel || !item.outputChannels)) item.ready = false;
            item.surfaceState = ['discovery-required', 'waiting-permission', 'selection-required', 'selecting', 'authorized', 'permission-denied'].includes(body.state) ? body.state : 'discovery-required';
            const proposal = q.poll(peer);
            return { requestedLabel: item.label, proposal, ready: item.ready };
          }
          case 'check': { const result = q.check(peer, id); return result.cancelled ? { ...result, state: q.status(id).state } : result; }
          case 'cancelled': if (!q.check(peer, id).cancelled || !item.cleanup.has(id)) throw Error('No cancelled acquisition.'); item.cleanup.set(id, true); return { ok: true };
          case 'progress': q.progress(peer, id, body.state); return { ok: true };
          case 'fail': q.fail(peer, id, body.stage); return { ok: true };
          case 'begin': q.begin(peer, id, body.header); return { ok: true };
          case 'chunk': q.chunk(peer, id, body.offset, body.channels); return { ok: true };
          case 'finish': q.finish(peer, id, body.sha256); return { ok: true };
          case 'close': item.ready = false; item.lostAt = now(); q.disconnect(peer); return { ok: true };
          default: throw Error('Invalid microphone operation.');
        }
      };
      try { item.origin = await startOrigin({ companion, ...(frameAncestor ? { frameAncestor } : {}) }); if (disposed || item.closed) { await item.origin.close(); throw Error('Microphone session closed.'); } return { id: item.id, launchUrl: item.origin.launchUrl }; }
      catch (error) { await close(item); throw error; }
    },
    status(id, credential) { const item = lookup(id, credential); item.lastSeen = now(); return { available: item.ready && now() - item.surfaceSeen < surfaceIdleMs && item.queue.available(), state: item.lostAt ? 'window-disconnected' : item.ready ? 'authorized' : item.surfaceState || 'awaiting-authorization', selectedLabel: item.ready ? item.selectedLabel : '', outputChannels: item.ready ? item.outputChannels : null }; },
    request(id, credential, action, ...args) {
      const item = lookup(id, credential); item.lastSeen = now(); const q = item.queue;
      if (action === 'submit') { if (!item.ready || now() - item.surfaceSeen >= surfaceIdleMs) throw Error('Authorize the microphone in its isolated window.'); if (args[0]?.channels !== item.outputChannels) throw Error('Recording channels must match the authorized microphone output.'); return q.submit(...args); }
      if (action === 'cancel') { const state = q.status(args[0]).state, required = state === 'acquiring'; if (required) item.cleanup.set(args[0], false); q.cancel(args[0]); return { cleanupRequired: required }; }
      if (action === 'cleanup') return { confirmed: item.cleanup.get(args[0]) === true };
      if (!['status', 'stop', 'open', 'read'].includes(action)) throw Error('Invalid workspace microphone operation.');
      return q[action](...args);
    },
    async close(id, credential) { await close(lookup(id, credential)); },
    async dispose() { if (disposed) return; disposed = true; clearInterval(timer); await Promise.all([...sessions.values()].map(close)); }
  });
}
