// Nodevision/ApplicationSystem/Instrumentation/deployment/ReleaseOwnership.test.mjs
// An ordinary-owned release or writable ancestor can never pass these necessary ownership observations.

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspectReleaseOwnership } from './ReleaseOwnership.mjs';

test('ordinary temporary release is reported failed, not physically eligible', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'nv-owner-'));
  try { const report = await inspectReleaseOwnership(dir); assert.equal(report.status, 'failed'); assert.ok(report.problems.includes(dir) || report.problems.includes(tmpdir())); }
  finally { await rm(dir, { recursive: true, force: true }); }
});
