// Nodevision/ApplicationSystem/Instrumentation/handoff/WorkspaceHandoff.test.mjs
// This module tests workspace policy and listener lifecycle without privileged access.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspaceHandoffManager } from './WorkspaceHandoff.mjs';

const policy = (ordinaryUid = 10, protectedUid = 20) => Buffer.from(JSON.stringify({ version: 1, purpose: 'physical-microphone', ordinaryUid, protectedUid, profileRoot: '/protected/profile', recordingDirectory: '/protected/recordings', reviewKeySha256: 'a'.repeat(64), releaseKeySha256: 'b'.repeat(64) }));
const waitFor = async predicate => { for (let i = 0; i < 50; i++) { if (predicate()) return; await new Promise(resolve => setTimeout(resolve, 20)); } throw Error('Lifecycle change timed out.'); };

test('workspace handoff retries policy and listener changes and tears down old sessions', async () => {
  let bytes, failListen = false, current, closeCount = 0, starts = 0;
  const manager = await createWorkspaceHandoffManager({ uid: 10, intervalMs: 100,
    readPolicy: async () => { if (!bytes) throw Object.assign(Error('missing'), { code: 'ENOENT' }); return bytes; },
    listen: async ({ queue }) => { starts++; if (failListen) throw Error('busy'); current = queue; return { async close() { closeCount++; } }; } });
  try {
    assert.equal(manager.status().state, 'not-configured');
    bytes = policy(11); await waitFor(() => manager.status().state === 'wrong-workspace-identity');
    bytes = Buffer.from('{}'); await waitFor(() => manager.status().state === 'invalid-policy');
    failListen = true; bytes = policy(); await waitFor(() => manager.status().state === 'listener-unavailable');
    failListen = false; await waitFor(() => manager.status().state === 'waiting-for-companion');
    const original = current, peer = {}; original.connect(peer); assert.equal(manager.status().state, 'companion-connected');
    const job = original.submit({ documentId: 'a.wav', revision: 0, sampleRate: 8000, duration: .001, channels: 1, mode: 'append', startFrame: 0, destination: 0 });
    bytes = policy(10, 30); await waitFor(() => current !== original);
    assert.equal(original.status(job.id).state, 'expired'); assert.throws(() => original.connect({}), /closed/); assert.equal(closeCount, 1);
    assert.equal(manager.status().state, 'waiting-for-companion');
    bytes = undefined; await waitFor(() => manager.status().state === 'not-configured');
    assert.equal(manager.queue, null); assert.equal(closeCount, 2); assert.ok(starts >= 3);
  } finally { await manager.close(); }
});
