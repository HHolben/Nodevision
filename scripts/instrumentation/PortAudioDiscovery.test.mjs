import test from 'node:test';
import assert from 'node:assert/strict';
import { createApplicationDeviceService } from '../../ApplicationSystem/public/DeviceManagement/ApplicationDeviceService.mjs';
import { registerPortAudioDiscovery } from './PortAudioDiscovery.mjs';

const endpoint = (index, name = 'HDA Intel: Generic Analog (hw:0,0)') => ({ index, name, host_api: 'ALSA', max_input_channels: 2, max_output_channels: 2, default_sample_rate: 44100 });
const listing = devices => ({ backend: 'PortAudio / python-sounddevice', devices });

test('explicit DMS observation refresh reconciles changing PortAudio endpoints without authority', async () => {
  const service = createApplicationDeviceService({}); let current = listing([endpoint(0)]), calls = 0;
  const registration = registerPortAudioDiscovery(service.trusted, async () => { calls++; return current; });
  try {
    assert.equal(calls, 0);
    assert.equal((await service.consumer.refresh('engineering.portaudio')).status, 'success');
    const first = service.consumer.list()[0];
    assert.equal(first.descriptor.origin, 'unknown'); assert.equal(first.state.authorization, 'unknown');
    assert.equal(first.state.connection, 'unknown'); assert.equal(first.state.operation, 'unknown');
    assert.ok(first.descriptor.channels.every(c => c.capabilities.every(cap => cap.support === 'potential')));
    const firstId = first.descriptor.identity.runtimeId;
    assert.throws(() => service.trusted.openSampledSignalSession({ runtimeId: firstId, configuration: { sampleRate: 48000, channelIds: [first.descriptor.channels[0].id], unit: 'normalized', mode: 'finite', maxFrames: 48000, encoding: 'float32' }, adapter: {} }), /not ready/);
    current = listing([endpoint(0, 'Different endpoint')]);
    assert.equal((await service.consumer.refresh('engineering.portaudio')).status, 'success');
    assert.equal(service.consumer.get(firstId).state.availability, 'unavailable');
    const replacement = service.consumer.list().find(d => d.descriptor.name === 'Different endpoint');
    assert.notEqual(replacement.descriptor.identity.runtimeId, firstId);
    current = listing([endpoint(0, 'Different endpoint'), endpoint(-1)]);
    assert.equal((await service.consumer.refresh('engineering.portaudio')).status, 'incomplete');
    assert.equal(service.consumer.get(replacement.descriptor.identity.runtimeId).state.availability, 'available');
    current = listing([endpoint(0, 'Different endpoint'), endpoint(0, 'Conflicting index')]);
    assert.equal((await service.consumer.refresh('engineering.portaudio')).status, 'incomplete');
    assert.equal(service.consumer.list().some(d => d.descriptor.name === 'Conflicting index'), false);
    current = listing([]); await service.consumer.refresh('engineering.portaudio');
    assert.equal(service.consumer.get(replacement.descriptor.identity.runtimeId).state.availability, 'unavailable');
  } finally { registration.dispose(); registration.dispose(); assert.equal(service.consumer.list().length, 0); service.dispose(); }
});

test('cancelled, failed and disposed enumerations cannot publish observations', async () => {
  const service = createApplicationDeviceService({}); const pending = [];
  const registration = registerPortAudioDiscovery(service.trusted, () => new Promise((resolve, reject) => pending.push({ resolve, reject })));
  const first = service.consumer.refresh('engineering.portaudio');
  service.consumer.cancel('engineering.portaudio'); pending[0].resolve(listing([endpoint(0)]));
  assert.equal((await first).status, 'cancelled'); assert.equal(service.consumer.list().length, 0);
  const failed = service.consumer.refresh('engineering.portaudio'); pending[1].reject(Error('unavailable'));
  assert.equal((await failed).status, 'provider-failure'); assert.equal(service.consumer.list().length, 0);
  const last = service.consumer.refresh('engineering.portaudio'); registration.dispose();
  pending[2].resolve(listing([endpoint(0)])); assert.equal((await last).status, 'disposed');
  assert.equal(service.consumer.list().length, 0); service.dispose();
});
