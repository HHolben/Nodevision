// Nodevision/ApplicationSystem/Instrumentation/deployment/CanaryProbe.test.mjs
// Same-identity test confirms that this harness reports accessible disposable canaries as a failure.

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { probeInstrumentationCanary } from './CanaryProbe.mjs';

test('same-identity access is reported as accessible, not a protected boundary', async () => {
  const runtime = await mkdtemp(join(tmpdir(), 'nv-canary-runtime-'));
  const child = spawn(process.execPath, [fileURLToPath(new URL('./CanaryHost.mjs', import.meta.url))], { env: { XDG_RUNTIME_DIR: runtime }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    const details = await new Promise((resolve, reject) => {
      let buffer = '', errors = ''; const timer = setTimeout(() => reject(Error('Canary host did not start.')), 5000);
      child.stderr.on('data', chunk => { errors += chunk; });
      child.once('exit', code => { clearTimeout(timer); reject(Error(`Canary host exited: ${code} ${errors}`)); });
      child.stdout.on('data', chunk => { buffer += chunk; if (buffer.includes('\n')) { clearTimeout(timer); resolve(JSON.parse(buffer.split('\n')[0])); } });
    });
    const result = await probeInstrumentationCanary(details.directory, details.pid);
    assert.equal(result['direct:launch'], true); assert.equal(result['direct:profile/marker'], true); assert.equal(result['unix-socket-connect'], true);
    assert.equal(result['direct:recordings/marker'], true); assert.equal(result['direct:sample-buffer'], true); assert.equal(result['config-write-open'], true);
  } finally {
    if (child.exitCode === null) { child.kill('SIGTERM'); await new Promise(resolve => child.once('exit', resolve)); }
    await rm(runtime, { recursive: true, force: true });
  }
});
