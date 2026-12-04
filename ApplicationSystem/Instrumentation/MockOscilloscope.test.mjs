// Nodevision/ApplicationSystem/Instrumentation/MockOscilloscope.test.mjs
// These tests verify simulated oscilloscope samples retain voltage units and use the existing acquisition session.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createMockOscilloscope } from './MockOscilloscope.mjs';
import { createSampledSignalSession } from '../public/DeviceManagement/SampledSignalSession.mjs';
import { createApplicationDeviceService } from '../public/DeviceManagement/ApplicationDeviceService.mjs';

const settings = () => ({ sampleRate: 1000, maxFrames: 8, trigger: { mode: 'immediate' }, channels: [{ id: 'ch1', amplitudeVolts: 2, offsetVolts: 3, frequencyHz: 125 }] });

test('simulated acquisition retains volts, timing, identity, and explicit synthetic calibration', async () => {
  const scope = createMockOscilloscope(settings()), config = scope.configuration.acquisition;
  scope.adapter.validate(config, { descriptor: { origin: 'simulated' } });
  assert.equal(scope.identity.origin, 'simulated'); assert.equal(scope.configuration.calibration.kind, 'synthetic');
  const token = {}, session = createSampledSignalSession({ config, adapter: scope.adapter, authorize: () => [token], current: item => item === token, watch: () => () => {}, release() {} });
  await session.start(); await session.closed; const result = session.takeResult();
  assert.equal(result.unit, 'V'); assert.equal(result.sampleRate, 1000); assert.equal(result.channels[0][0], 3);
  assert.equal(result.channels[0][2], 5); assert.equal(result.frames, 8);
});

test('unreviewed units, physical sources, unsupported triggering and invalid timing fail closed', () => {
  for (const input of [{ ...settings(), trigger: { mode: 'edge', levelVolts: 1 } }, { ...settings(), channels: [{ id: 'ch1', amplitudeVolts: 2, offsetVolts: 0, frequencyHz: 501 }] }, { ...settings(), channels: [{ id: 'ch1', amplitudeVolts: NaN, offsetVolts: 0, frequencyHz: 1 }] }]) assert.throws(() => createMockOscilloscope(input));
  const scope = createMockOscilloscope(settings());
  assert.throws(() => scope.adapter.validate({ ...scope.configuration.acquisition, unit: 'normalized' }, { descriptor: { origin: 'simulated' } }), /voltage/);
  assert.throws(() => scope.adapter.start({ config: { ...scope.configuration.acquisition, unit: 'normalized' } }), /voltage/);
  assert.throws(() => scope.adapter.validate(scope.configuration.acquisition, { descriptor: { origin: 'physical' } }), /simulated/);
});

test('simulated voltage acquisition uses the existing per-channel DMS review', async () => {
  const service = createApplicationDeviceService({}), admin = service.trusted.registryAdmin;
  const provider = admin.registerProvider({ id: 'instrument.mock-scope', name: 'Simulated oscilloscope', interfaceVersion: '1.0', origins: ['simulated'], transports: [], implementationTypes: [], operations: [], discovery: 'none' });
  provider.registerAdapter({ id: 'simulated-voltage', name: 'Voltage input', interfaceVersion: '1.0' });
  const identity = { providerId: 'instrument.mock-scope', runtimeId: 'scope' };
  const descriptor = { schemaVersion: '1.0', identity, name: 'Mock scope', origin: 'simulated', classifications: ['device.measurement.oscilloscope'], capabilities: [], channels: [{ id: 'ch1', direction: 'input', unit: 'V', representation: { kind: 'sampled-signal' }, capabilities: [{ id: 'acquisition.sampled-signal', support: 'adapter' }] }] };
  const state = { schemaVersion: '1.0', ...identity, revision: 1, observedAt: Date.now(), availability: 'available', connection: 'connected', operation: 'ready', authorization: 'unknown', capabilities: [{ id: 'acquisition.sampled-signal', status: 'available' }], channels: [{ id: 'ch1', availability: 'available' }] };
  const registered = provider.registerDevice('simulated-voltage', descriptor, state), channel = registered.channels.ch1;
  const scope = createMockOscilloscope({ ...settings(), channels: [{ ...settings().channels[0], id: channel }] });
  const owner = service.trusted.permissionAdmin.createSession('scope test'), principal = service.trusted.permissionAdmin.createPrincipal(owner, 'scope display');
  try {
    const review = service.trusted.prepareAcquisitionReview({ principal, runtimeId: registered.runtimeId, configuration: scope.configuration.acquisition, adapter: scope.adapter });
    assert.equal(review.description.unit, 'V'); assert.deepEqual(review.description.channels, [channel]);
    const session = review.decide('approve'); await session.start(); await session.closed;
    const capture = session.takeResult(); assert.equal(capture.unit, 'V'); assert.equal(capture.channels[0][2], 5); review.dispose();
  } finally { service.dispose(); }
});
