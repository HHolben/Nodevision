// Nodevision/ApplicationSystem/Instrumentation/handoff/HandoffQueue.mjs
// This module holds one untrusted recording proposal and its explicitly released result.
import { randomBytes } from 'node:crypto';
import { validateHandoffProposal } from './HandoffProposal.mjs';

const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const id = () => randomBytes(24).toString('hex');
const failures = Object.freeze({ proposal: 'Protected proposal was denied or interrupted.', native: 'Protected native service is unavailable.', discovery: 'Protected microphone discovery failed.', selection: 'No protected microphone was selected or enrollment failed.', acquisition: 'Protected acquisition was denied or failed.', release: 'Protected result release was denied or failed.', transfer: 'Released recording transfer failed.' });

export function createHandoffQueue({ now = Date.now, lifetimeMs = 600000, reviewIdleMs = 15000, companionIdleMs = 10000 } = {}) {
  if (typeof now !== 'function' || !Number.isSafeInteger(lifetimeMs) || lifetimeMs < 1000 || lifetimeMs > 600000 ||
      !Number.isSafeInteger(reviewIdleMs) || reviewIdleMs < 1000 || reviewIdleMs > 180000 ||
      !Number.isSafeInteger(companionIdleMs) || companionIdleMs < 1000 || companionIdleMs > 120000) throw TypeError('Invalid handoff lifetime.');
  let job, companion, seenAt = 0, cooldownUntil = 0, disposed = false;
  const expire = () => { if (job && !['expired', 'cancelled', 'failed', 'consumed'].includes(job.state) && (now() >= job.expiresAt || now() - job.lastSeen > (['pending', 'reviewing', 'waiting-desktop', 'releasing'].includes(job.state) ? reviewIdleMs : 15000))) { job.state = 'expired'; job.data = null; } };
  // Release samples even when both the editor and companion have disappeared.
  const expiryTimer = setInterval(expire, 1000); expiryTimer.unref?.();
  const lookup = token => { expire(); if (!job || job.id !== token) throw Error('Recording request unavailable.'); return job; };
  const owned = (owner, token) => { const record = lookup(token); if (companion !== owner || record.owner !== owner || ['cancelled', 'expired', 'failed', 'completed', 'consumed'].includes(record.state)) throw Error('Recording request ownership ended.'); return record; };
  return Object.freeze({
    dispose() { disposed = true; clearInterval(expiryTimer); companion = null; seenAt = 0; if (job) { job.data = null; job.state = 'expired'; } },
    connect(owner) { if (disposed || !owner || companion) throw Error('Protected companion already connected or handoff closed.'); companion = owner; seenAt = now(); },
    disconnect(owner) { if (companion !== owner) return; companion = null; seenAt = 0; if (job && (job.owner === owner || job.state === 'pending') && !['completed', 'consumed', 'cancelled', 'expired', 'failed'].includes(job.state)) { job.state = 'failed'; job.data = null; job.reason = 'Protected companion disconnected.'; } },
    available() { return Boolean(companion && now() - seenAt < companionIdleMs); },
    submit(proposal) {
      expire();
      if (!this.available() || (job && !['cancelled', 'expired', 'failed', 'consumed'].includes(job.state)) || now() < cooldownUntil) throw Error('Protected instrumentation is unavailable or busy.');
      const validated = validateHandoffProposal(proposal);
      job = { id: id(), proposal: validated, expiresAt: now() + lifetimeMs, lastSeen: now(), state: 'pending', owner: null, data: null, next: 0, reason: '' };
      return { id: job.id, expiresAt: job.expiresAt };
    },
    status(token) { const r = lookup(token); if (!['expired', 'cancelled', 'failed', 'consumed'].includes(r.state)) r.lastSeen = now(); return { state: r.state, reason: r.reason, expiresAt: r.expiresAt }; },
    cancel(token) { const r = lookup(token); if (['completed', 'consumed'].includes(r.state)) { r.state = 'cancelled'; r.data = null; return; } if (!['failed', 'expired'].includes(r.state)) { r.state = 'cancelled'; r.data = null; } },
    stop(token) { const r = lookup(token); if (r.state !== 'acquiring') throw Error('Acquisition is not in progress.'); r.stopRequested = true; },
    poll(owner) { if (companion !== owner) throw Error('Protected companion unavailable.'); seenAt = now(); expire(); if (!job || job.state !== 'pending') return null; job.owner = owner; job.state = 'reviewing'; cooldownUntil = now() + 5000; return { id: job.id, expiresAt: job.expiresAt, proposal: structuredClone(job.proposal) }; },
    check(owner, token) { if (companion !== owner) throw Error('Protected companion unavailable.'); seenAt = now(); const r = lookup(token); if (r.owner !== owner) throw Error('Recording request ownership ended.'); return { cancelled: ['cancelled', 'expired', 'failed', 'consumed'].includes(r.state), stop: r.stopRequested === true }; },
    progress(owner, token, state) {
      const r = owned(owner, token), transitions = { reviewing: ['reviewing', 'waiting-desktop', 'acquiring'],
        'waiting-desktop': ['waiting-desktop', 'reviewing'], acquiring: ['acquiring', 'releasing'], releasing: ['releasing'] };
      if (!transitions[r.state]?.includes(state)) throw Error('Invalid recording state transition.');
      r.state = state; seenAt = now();
    },
    fail(owner, token, stage) { const r = owned(owner, token); r.state = 'failed'; r.reason = Object.hasOwn(failures, stage) ? failures[stage] : 'Protected request was denied or failed.'; r.data = null; cooldownUntil = now() + 5000; },
    begin(owner, token, header) {
      const r = owned(owner, token), p = r.proposal;
      if (r.state !== 'releasing' || !exact(header, ['documentId', 'revision', 'frames', 'sampleRate', 'channels']) || header.documentId !== p.documentId || header.revision !== p.revision || !Number.isSafeInteger(header.frames) || header.frames < 1 || header.frames > Math.round(p.sampleRate * p.duration) || header.sampleRate !== p.sampleRate || header.channels !== p.channels || header.frames * header.channels > 4000000) throw Error('Released recording header differs from the proposal.');
      r.data = { header: structuredClone(header), channels: Array.from({ length: p.channels }, () => new Float32Array(header.frames)) }; r.next = 0; r.state = 'transferring';
    },
    chunk(owner, token, offset, channels) {
      const r = owned(owner, token), data = r.data;
      if (r.state !== 'transferring' || !data || offset !== r.next || !Array.isArray(channels) || channels.length !== data.channels.length || !Array.isArray(channels[0]) || channels[0].length < 1 || channels[0].length > 8192 || channels.some(channel => !Array.isArray(channel) || channel.length !== channels[0].length || channel.some(value => !Number.isFinite(value) || Math.abs(value) > 1)) || offset + channels[0].length > data.header.frames) throw Error('Malformed released recording chunk.');
      channels.forEach((channel, index) => data.channels[index].set(channel, offset)); r.next += channels[0].length;
    },
    finish(owner, token, sha256) { const r = owned(owner, token); if (r.state !== 'transferring' || !r.data || r.next !== r.data.header.frames || !/^[a-f0-9]{64}$/.test(sha256 || '')) throw Error('Released recording transfer is incomplete.'); r.data.header.sha256 = sha256; r.state = 'completed'; r.next = 0; },
    open(token) { const r = lookup(token); if (r.state !== 'completed' || !r.data || r.opened) throw Error('Released recording unavailable.'); r.lastSeen = now(); r.opened = true; return structuredClone(r.data.header); },
    read(token, offset, frames) { const r = lookup(token); if (r.state !== 'completed' || !r.opened || offset !== r.next || !Number.isSafeInteger(frames) || frames < 1 || frames > 8192 || offset + frames > r.data.header.frames) throw Error('Invalid released recording range.'); r.lastSeen = now(); const channels = r.data.channels.map(channel => Array.from(channel.subarray(offset, offset + frames))); r.next += frames; if (r.next === r.data.header.frames) { r.state = 'consumed'; r.data = null; } return { offset, channels }; }
  });
}
