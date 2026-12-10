// Test the DMS projection without querying or opening physical devices.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createApplicationDeviceService } from '../../ApplicationSystem/public/DeviceManagement/ApplicationDeviceService.mjs';
import { portAudioObservation } from './PortAudioObservation.mjs';

test('an observed PortAudio endpoint is registered without claiming physical origin or granting capture', () => {
  const observation = portAudioObservation({ index: 2, name: 'Fixture duplex', host_api: 'Fixture', max_input_channels: 2, max_output_channels: 2, default_sample_rate: 48000 });
  assert.equal(observation.descriptor.origin, 'unknown'); assert.equal(observation.state.authorization, 'unknown');
  assert.deepEqual(observation.descriptor.channels.map(channel => channel.direction), ['input', 'output']);
  const service = createApplicationDeviceService({});
  try {
    const provider = service.trusted.registryAdmin.registerProvider({ id: 'engineering.portaudio', name: 'Engineering observation', interfaceVersion: '1.0', origins: ['unknown'], transports: [], implementationTypes: [], operations: [], discovery: 'none' });
    provider.registerAdapter({ id: 'observation', name: 'Enumeration only', interfaceVersion: '1.0' });
    const result = provider.registerDevice('observation', observation.descriptor, observation.state);
    const device = service.consumer.get(result.runtimeId);
    assert.equal(device.state.authorization, 'unknown'); assert.equal(device.state.operation, 'unknown');
    assert.ok(device.descriptor.channels.every(channel => channel.capabilities.every(cap => cap.support === 'potential')));
  } finally { service.dispose(); }
});

test('invalid observations cannot assert an endpoint', () => {
  assert.throws(() => portAudioObservation({ index: -1, name: 'bad', host_api: 'x', max_input_channels: 1, max_output_channels: 0, default_sample_rate: 48000 }));
});
