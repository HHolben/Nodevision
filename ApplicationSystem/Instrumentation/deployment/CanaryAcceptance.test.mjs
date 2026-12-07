// Nodevision/ApplicationSystem/Instrumentation/deployment/CanaryAcceptance.test.mjs
// These tests verify that the acceptance runner refuses same-identity and missing-process probes. They do not simulate or claim cross-identity isolation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runCanaryAcceptance } from './CanaryAcceptance.mjs';

test('same-identity or privileged canary observers cannot produce acceptance', async () => {
  await assert.rejects(runCanaryAcceptance({ directory: '/tmp/nodevision-canary-test', pid: process.pid, expectedUid: process.getuid() }), /Distinct non-root/);
  await assert.rejects(runCanaryAcceptance({ directory: '/tmp/nodevision-canary-test', pid: process.pid, expectedUid: 0 }), /Distinct non-root/);
});

test('missing protected processes and incorrect kernel identities fail closed', async () => {
  const otherUid = process.getuid() === 1 ? 2 : 1;
  await assert.rejects(runCanaryAcceptance({ directory: '/tmp/nodevision-canary-test', pid: process.pid, expectedUid: otherUid }), /UID differs/);
  await assert.rejects(runCanaryAcceptance({ directory: '/tmp/nodevision-canary-test', pid: 2147483647, expectedUid: otherUid }));
});
