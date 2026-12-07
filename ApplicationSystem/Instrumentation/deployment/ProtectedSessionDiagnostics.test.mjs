// Nodevision/ApplicationSystem/Instrumentation/deployment/ProtectedSessionDiagnostics.test.mjs
// These tests exercise diagnostic failure states with disposable directories. Successful observations never authorize physical devices.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { inspectProtectedSession } from './ProtectedSessionDiagnostics.mjs';

test('missing or forged desktop settings cannot make a session physically eligible', async () => {
  const directory = await mkdtemp('/tmp/nv-session-diagnostics-');
  try {
    const result = await inspectProtectedSession({ release: directory, environment: { XDG_RUNTIME_DIR: directory, XDG_SESSION_TYPE: 'wayland', WAYLAND_DISPLAY: '../unsafe', DBUS_SESSION_BUS_ADDRESS: 'unix:path=/tmp/other' } });
    assert.equal(result.runtime, 'observed'); assert.equal(result.waylandSocket, 'failed');
    assert.equal(result.sessionBus, 'unavailable'); assert.equal(result.physicalEligible, false);
    assert.notEqual(result.releaseOwnership.status, 'accepted');
  } finally { await rm(directory, { recursive: true, force: true }); }
});
