// The installed guest probes must enter the unchanged production gate without arguments.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
test('validated qualification modes are consumed before the deployment gate', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'nv-p2-probe-'));
  try {
    const loader = join(directory, 'loader.mjs'), gate = join(directory, 'gate.mjs');
    await writeFile(loader, `export async function resolve(specifier, context, next) {
      if (specifier === './PhysicalDeploymentGate.mjs') return { url: ${JSON.stringify(new URL('file://' + gate).href)}, shortCircuit: true };
      return next(specifier, context);
    }`);
    await writeFile(gate, `export async function verifyPhysicalDeployment() {
      if (process.argv.length !== 2) throw Error('arguments reached gate');
      if (process.env.NV_PROBE_FAULT === 'incorrect-config') throw Error('Clocked qualification audio files differ from their reviewed policy.');
      if (process.env.NV_PROBE_FAULT === 'missing-plugin') { const e = Error('missing'); e.code = 'ENOENT'; e.path = '/opt/nodevision-instrumentation/p2-audio/libasound_module_pcm_nvclock.so'; throw e; }
      throw Error('gate reached without arguments');
    }`);
    const base = 'ApplicationSystem/Instrumentation/deployment/';
    for (const mode of ['incorrect-config', 'missing-plugin']) {
      const result = await run(process.execPath, ['--experimental-loader', loader, base + 'PhysicalAudioFaultQualification.mjs', mode], { env: { ...process.env, NV_PROBE_FAULT: mode } });
      assert.ok(result.stdout, `Probe returned no report: ${result.stderr}`);
      assert.equal(JSON.parse(result.stdout).mode, mode);
    }
    await assert.rejects(run(process.execPath, ['--experimental-loader', loader, base + 'PhysicalSocketIntegrityQualification.mjs', '--wrong-owner']), /gate reached without arguments/);
    await assert.rejects(run(process.execPath, ['--experimental-loader', loader, base + 'PhysicalAudioFaultQualification.mjs', 'other']), /Choose an explicit guest audio fault/);
    await assert.rejects(run(process.execPath, ['--experimental-loader', loader, base + 'PhysicalSocketIntegrityQualification.mjs', '--other']), /Invalid guest qualification probe arguments/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
