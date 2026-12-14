// Nodevision/ApplicationSystem/Instrumentation/native/LinuxQualificationPortAudio.test.mjs
// Test the guarded synthetic PortAudio selection without device access.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLinuxQualificationPortAudio } from './LinuxQualificationPortAudio.mjs';
import { createNativePortAudioDiscovery } from './NativePortAudioDiscovery.mjs';

const input = { index: 1, name: 'nv_p2_clocked', host_api: 'ALSA', max_input_channels: 2, max_output_channels: 0, default_sample_rate: 48000 };
test('the guarded guest selects only the clocked ALSA endpoint', async () => {
  let devices = [input], active = true;
  const gate = { qualificationAudio: true, environment: {}, async assertCurrent() { if (!active) throw Error('Gate invalid.'); } };
  const provider = createLinuxQualificationPortAudio({ gate, makePortAudio(options) {
    assert.equal(options.alsaConfig, '/etc/nodevision-instrumentation/p2-clocked-alsa.conf');
    assert.equal(options.pluginDirectory, '/opt/nodevision-instrumentation/p2-audio');
    return createNativePortAudioDiscovery({ enumerate: async () => ({ backend: 'PortAudio / python-sounddevice', devices }), spawnProcess: () => assert.fail('No worker expected'), workerPath: '/fixture/worker.py' });
  } });
  try {
    const [candidate] = await provider.refresh(); assert.equal((await provider.describeCandidate(candidate)).serial, 'qualification-only');
    devices = [{ ...input, name: 'physical input' }]; await assert.rejects(provider.refresh(), /Unexpected qualification/); assert.deepEqual(provider.catalog.list(), []);
    devices = [input]; await provider.refresh(); active = false; await assert.rejects(provider.refresh(), /Gate invalid/);
  } finally { provider.dispose(); }
  assert.throws(() => createLinuxQualificationPortAudio({ gate: { environment: {}, assertCurrent() {} } }), /verified qualification/);
});
