// Nodevision/ApplicationSystem/Instrumentation/ProtectedDeploymentDiagnostics.test.mjs
// Diagnostics must never treat ordinary filesystem observations as physical activation eligibility.

import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectProtectedDeployment } from './ProtectedDeploymentDiagnostics.mjs';

test('deployment observations are read-only and permanently fail closed', async () => {
  const report = await inspectProtectedDeployment({ sourcePath: process.cwd() });
  assert.equal(report.physicalEligible, false); assert.ok(report.sourcePath.length); assert.ok(report.executablePath.length); assert.ok(report.blockers.length >= 3);
  assert.equal(report.uid, process.getuid?.() ?? null);
  assert.equal(report.sourcePath.at(-1).path, '/');
  await assert.rejects(inspectProtectedDeployment({ sourcePath: '' }));
});
