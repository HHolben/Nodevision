// Nodevision/ApplicationSystem/Instrumentation/native/LinuxNativePortAudio.test.mjs
// This module verifies Linux PortAudio process composition with synthetic process fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLinuxNativePortAudio } from './LinuxNativePortAudio.mjs';
import { spawnSimulatedPortAudio } from '../../public/DeviceManagement/SimulatedPortAudioWorker.mjs';

test('Linux composition enumerates only on demand and uses a restricted worker environment', async () => {
  let discoveries = 0, workers = 0;
  const execute = (command, args, options, callback) => {
    discoveries++; assert.equal(command, '/usr/bin/python3'); assert.equal(args[1], 'list'); assert.equal(options.env.XDG_RUNTIME_DIR, '/run/user/123'); assert.equal(options.env.NODE_OPTIONS, undefined);
    callback(null, JSON.stringify({ backend: 'PortAudio / python-sounddevice', devices: [{ index: 0, name: 'Fixture', host_api: 'Fake', max_input_channels: 2, max_output_channels: 0, default_sample_rate: 48000 }] }));
  };
  const launch = (command, args, options) => { workers++; assert.equal(command, '/usr/bin/python3'); assert.equal(options.env.PYTHONNOUSERSITE, '1'); return spawnSimulatedPortAudio('python3', args, options); };
  assert.throws(() => createLinuxNativePortAudio({ environment: { LD_PRELOAD: '/untrusted' }, execute, launch }), /environment/);
  assert.throws(() => createLinuxNativePortAudio({ alsaConfig: '/tmp/untrusted.conf', execute, launch }), /reviewed ALSA/);
  const provider = createLinuxNativePortAudio({ environment: { XDG_RUNTIME_DIR: '/run/user/123' }, execute, launch });
  try {
    assert.equal(discoveries, 0); assert.equal(workers, 0);
    const [candidate] = await provider.refresh(); assert.equal(discoveries, 1); assert.equal(candidate.availability, 'needs-enrollment'); assert.equal(workers, 0);
    const handle = provider.enroll({ source: candidate.id, instanceId: candidate.instanceId }); const lease = await handle.ready; assert.equal(discoveries, 2); assert.equal(workers, 0);
    const [choice] = lease.catalog.list(), selected = { source: choice.id, instanceId: choice.instanceId, channels: [0, 1] };
    const settings = lease.configure({ sampleRate: 8000, duration: .016 }, selected), recorder = lease.createProvider();
    const review = recorder.prepare({ settings, frames: 128 }); await recorder.verify(); const session = review.decide('approve');
    await session.start(); await session.closed; assert.equal(session.state, 'completed'); assert.equal(workers, 1); assert.equal(session.takeResult().frames, 128);
    review.dispose(); handle.dispose();
  } finally { provider.dispose(); }
});
