// Nodevision/ApplicationSystem/Instrumentation/deployment/FedoraPreflight.test.mjs
// The preflight reports observations and never authorizes a physical launch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { parseOsRelease, inspectFedoraPreflight } from './FedoraPreflight.mjs';
import { buildInstrumentationRelease } from './ReleaseBuilder.mjs';

test('operating-system metadata is parsed as data and bounded', () => {
  assert.deepEqual({ ...parseOsRelease('ID=fedora\nVERSION_ID="41"\nPRETTY_NAME="Fedora Linux"\nUNRELATED=$(touch /tmp/never)\n') }, { id: 'fedora', idLike: null, version: '41', name: 'Fedora Linux' });
  assert.equal(parseOsRelease('ID="fedora\\"test"').id, 'fedora"test');
  assert.throws(() => parseOsRelease('x'.repeat(16385)), /metadata/);
});

test('forged session fields and a consistent simulation release never produce physical eligibility', async () => {
  const temporary = await mkdtemp('/tmp/nv-fedora-preflight-'), release = join(temporary, 'release');
  try {
    await buildInstrumentationRelease(release);
    const report = await inspectFedoraPreflight({ release, environment: { XDG_RUNTIME_DIR: temporary, XDG_SESSION_TYPE: 'wayland', WAYLAND_DISPLAY: '../invalid', DISPLAY: ':0' } });
    assert.equal(report.physicalEligible, false); assert.equal(report.session.waylandSocket, 'failed');
    assert.equal(report.release.status, 'inspected'); assert.equal(report.release.integrity.physicalEligible, false);
    assert.equal(report.release.integrity.authenticity, 'unverified'); assert.ok(report.checksStillRequired.length >= 5);
    assert.equal(JSON.stringify(report).includes('WAYLAND_DISPLAY'), false);
    await assert.rejects(inspectFedoraPreflight({ release: 'relative' }), /absolute/);
  } finally { await rm(temporary, { recursive: true, force: true }); }
});
