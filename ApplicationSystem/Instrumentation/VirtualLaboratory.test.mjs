// Nodevision/ApplicationSystem/Instrumentation/VirtualLaboratory.test.mjs
// This exercises registry-scoped output authorization, simulated connection, and DMS acquisition.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createApplicationDeviceService } from '../public/DeviceManagement/ApplicationDeviceService.mjs';
import { createSimulatedFunctionGenerator } from './SimulatedFunctionGenerator.mjs';
import { createVirtualInstrumentConnection, createVirtualScopeAdapter } from './VirtualInstrumentConnection.mjs';
import { createEngineeringWaveform } from './EngineeringWaveform.mjs';
import { measureWaveform } from './WaveformMeasurements.mjs';
import { createFakeTekDpo2000b } from './FakeTekDpo2000b.mjs';
import { createCapturedVoltageAdapter } from './CapturedVoltageAdapter.mjs';

function setup() {
  const service = createApplicationDeviceService({}), registry = service.trusted.registryAdmin, admin = service.trusted.permissionAdmin;
  let generatorProvider;
  function register(providerId, adapterId, capability, direction) {
    const provider = registry.registerProvider({ id: providerId, name: 'Test device', interfaceVersion: '1.0', origins: ['simulated'], transports: [], implementationTypes: [], operations: [], discovery: 'none' });
    if (providerId === 'instrument.virtual-generator') generatorProvider = provider;
    provider.registerAdapter({ id: adapterId, name: 'Test adapter', interfaceVersion: '1.0' });
    if (providerId === 'instrument.mock-scope') provider.registerAdapter({ id: 'tek-fake-voltage', name: 'Fake Tek', interfaceVersion: '1.0' });
    const identity = { providerId, runtimeId: 'test-device' };
    const descriptor = { schemaVersion: '1.0', identity, name: 'Test device', origin: 'simulated', classifications: ['device.measurement'], capabilities: [], channels: [{ id: 'ch1', direction, unit: 'V', representation: { kind: 'sampled-signal' }, capabilities: [{ id: capability, support: 'adapter' }] }] };
    const state = { schemaVersion: '1.0', ...identity, revision: 1, observedAt: Date.now(), availability: 'available', connection: 'connected', operation: 'ready', authorization: 'unknown', capabilities: [{ id: capability, status: 'available' }], channels: [{ id: 'ch1', availability: 'available' }] };
    const device = provider.registerDevice(adapterId, descriptor, state);
    if (providerId !== 'instrument.mock-scope') return device;
    const fakeIdentity = { providerId, runtimeId: 'fake-tek' };
    return { device, fake: provider.registerDevice('tek-fake-voltage', { ...descriptor, identity: fakeIdentity }, { ...state, ...fakeIdentity }) };
  }
  const generator = register('instrument.virtual-generator', 'simulated-output', 'generation.sampled-signal', 'output');
  const scopeDevices = register('instrument.mock-scope', 'simulated-voltage', 'acquisition.sampled-signal', 'input'), scope = scopeDevices.device, fake = scopeDevices.fake;
  const owner = admin.createSession('laboratory'), principal = admin.createPrincipal(owner, 'test panel');
  return { service, admin, generator, generatorProvider, scope, fake, principal };
}
const settings = channelId => ({ channelId, waveform: 'sine', frequencyHz: 1000, amplitude: 2, amplitudeRepresentation: 'peak-to-peak', offsetVolts: 0, phaseDegrees: 0, dutyCycle: .5, load: 'ideal-high-impedance' });
function grant(f, operation, duration = 'once') {
  const id = f.service.consumer.permissions.request(f.principal, { target: 'device', runtimeId: f.generator.runtimeId, channelId: f.generator.channels.ch1, capability: 'generation.sampled-signal', operation, accessMode: 'write' }, { duration });
  return f.admin.decide(id, 'granted').ruleId;
}

test('explicit output enable, virtual acquisition, revocation and disposal', async () => {
  const f = setup(), generator = createSimulatedFunctionGenerator(), channel = f.generator.channels.ch1;
  try {
    const session = f.service.trusted.openSampledSignalOutputSession({ principal: f.principal, runtimeId: f.generator.runtimeId, channelId: channel, adapter: generator });
    assert.throws(() => session.configure(settings(channel)), /authorization denied/);
    grant(f, 'configuration'); session.configure(settings(channel)); assert.equal(session.state, 'configured');
    assert.throws(() => session.enable(), /authorization denied/);
    const rule = grant(f, 'enable-output', 'session'); session.enable(); assert.equal(generator.snapshot().enabled, true);
    const connection = createVirtualInstrumentConnection({ source: generator, sourceDevice: f.generator.runtimeId, sourceChannel: channel, destinationDevice: f.scope.runtimeId, destinationChannel: f.scope.channels.ch1 });
    const sampleRate = 100000, maxFrames = 1000, config = { sampleRate, maxFrames, channelIds: [f.scope.channels.ch1], unit: 'V', mode: 'finite', encoding: 'float32' };
    const adapter = createVirtualScopeAdapter({ connection, providerId: 'instrument.mock-scope', adapterId: 'simulated-voltage', channelId: config.channelIds[0], sampleRate, frames: maxFrames });
    const review = f.service.trusted.prepareAcquisitionReview({ principal: f.principal, runtimeId: f.scope.runtimeId, configuration: config, adapter });
    const acquisition = review.decide('approve'); await acquisition.start(); await acquisition.closed;
    const result = acquisition.takeResult(), m = measureWaveform(createEngineeringWaveform({ samples: result.channels[0], interval: 1 / sampleRate, channel: 'CH1' }));
    assert.ok(Math.abs(m.frequency - 1000) < .01); assert.ok(Math.abs(m.peakToPeak - 2) < .0001); assert.ok(Math.abs(m.rms - Math.SQRT1_2) < .0001);
    f.admin.revoke(rule); await new Promise(resolve => setTimeout(resolve, 0)); assert.equal(session.state, 'revoked'); assert.equal(generator.snapshot().enabled, false);
    assert.throws(() => connection.snapshot(), /disabled/); connection.disconnect(); assert.throws(() => connection.snapshot(), /disconnected/);
    review.dispose(); session.dispose(); generator.dispose();
  } finally { f.service.dispose(); }
});

test('generator waveform semantics and unsupported RMS are deterministic', () => {
  const generator = createSimulatedFunctionGenerator(), channel = 'out';
  for (const [waveform, at, expected] of [['square', 0, 1], ['triangle', .0005, 1], ['sawtooth', 0, -1], ['dc', 0, 0]]) {
    const input = { ...settings(channel), waveform }; generator.configure(generator.validate(input, channel)); generator.enable();
    assert.ok(Math.abs(generator.snapshot().sample(at) - expected) < 1e-9); generator.disable();
  }
  assert.throws(() => generator.validate({ ...settings(channel), waveform: 'triangle', amplitudeRepresentation: 'rms' }, channel)); generator.dispose();
});

test('fake Tek acquisition reads and calibrates after actual DMS review', async () => {
  const f = setup();
  try {
    const channelId = f.fake.channels.ch1, fake = createFakeTekDpo2000b({ channel: 'CH1', channelId, sampleRate: 10000, frames: 1000 });
    const configuration = { sampleRate: 10000, maxFrames: 1000, channelIds: [channelId], unit: 'V', mode: 'finite', encoding: 'float64', timing: { interval: .0001, origin: -.025 } };
    const review = f.service.trusted.prepareAcquisitionReview({ principal: f.principal, runtimeId: f.fake.runtimeId, configuration, adapter: fake.adapter });
    assert.equal(fake.capture, undefined);
    const session = review.decide('approve'); await session.start(); await session.closed;
    const result = session.takeResult();
    assert.equal(fake.capture.identity.model, 'DPO2004B'); assert.equal(fake.capture.waveform.calibration.xZero, -.025); assert.deepEqual(result.timing, { interval: .0001, origin: -.025 }); assert.equal(result.channels[0].length, 1000); review.dispose();
  } finally { f.service.dispose(); }
});


test('engineering capture retains non-audio sample timing through the reviewed DMS session', async () => {
  const f = setup();
  try {
    const channelId = f.fake.channels.ch1, interval = 1.234567e-9, origin = -3.2e-8;
    const waveform = { volts: new Float64Array([1, -2, 3]), unit: 'V', sampleRate: 1 / interval, frames: 3, calibration: { xIncrement: interval, xZero: origin } };
    const configuration = { sampleRate: waveform.sampleRate, maxFrames: 3, channelIds: [channelId], unit: 'V', mode: 'finite', encoding: 'float64', timing: { interval, origin } };
    const adapter = createCapturedVoltageAdapter(waveform, { channelId, providerId: 'instrument.mock-scope', adapterId: 'tek-fake-voltage' });
    const review = f.service.trusted.prepareAcquisitionReview({ principal: f.principal, runtimeId: f.fake.runtimeId, configuration, adapter });
    assert.deepEqual(review.description.timing, { interval, origin });
    const session = review.decide('approve'); await session.start(); await session.closed;
    const result = session.takeResult(); assert.deepEqual(result.timing, { interval, origin }); assert.deepEqual([...result.channels[0]], [1, -2, 3]);
    review.dispose();
  } finally { f.service.dispose(); }
});

test('expired output authorization and consumer disposal disable the simulated source', async () => {
  const f = setup(), generator = createSimulatedFunctionGenerator(), channelId = f.generator.channels.ch1;
  try {
    const output = f.service.trusted.openSampledSignalOutputSession({ principal: f.principal, runtimeId: f.generator.runtimeId, channelId, adapter: generator });
    grant(f, 'configuration'); output.configure(settings(channelId));
    const request = f.service.consumer.permissions.request(f.principal, { target: 'device', runtimeId: f.generator.runtimeId, channelId, capability: 'generation.sampled-signal', operation: 'enable-output', accessMode: 'write' }, { duration: 'until', expiresAt: Date.now() + 60 });
    f.admin.decide(request, 'granted'); output.enable(); assert.equal(generator.snapshot().enabled, true);
    await new Promise(resolve => setTimeout(resolve, 180));
    assert.equal(output.state, 'revoked'); assert.equal(generator.snapshot().enabled, false);
    output.dispose(); assert.equal(output.state, 'disposed'); generator.dispose();
  } finally { f.service.dispose(); }
});


test('device disappearance disables its simulated output and releases its connection', async () => {
  const f = setup(), generator = createSimulatedFunctionGenerator(), channelId = f.generator.channels.ch1;
  try {
    const output = f.service.trusted.openSampledSignalOutputSession({ principal: f.principal, runtimeId: f.generator.runtimeId, channelId, adapter: generator });
    grant(f, 'configuration'); output.configure(settings(channelId)); grant(f, 'enable-output', 'session'); output.enable();
    const connection = createVirtualInstrumentConnection({ source: generator, sourceDevice: f.generator.runtimeId, sourceChannel: channelId, destinationDevice: f.scope.runtimeId, destinationChannel: f.scope.channels.ch1 });
    f.generatorProvider.deregisterDevice(f.generator.runtimeId);
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(output.state, 'disconnected'); assert.equal(generator.snapshot().enabled, false); assert.throws(() => connection.snapshot(), /disabled/);
    connection.disconnect(); output.dispose(); generator.dispose();
  } finally { f.service.dispose(); }
});

test('sampled routes fail closed on authorization errors and invalid source values', async () => {
  let allowed = true, value = 1;
  const source = { snapshot: () => ({ enabled: true, configuration: { frequencyHz: 1 }, sample: () => value }) };
  const connection = createVirtualInstrumentConnection({ source, sourceDevice: 'generator', sourceChannel: 'out', destinationDevice: 'scope', destinationChannel: 'in', authorized: () => { if (!allowed) throw Error('permission unavailable'); return true; } });
  const adapter = createVirtualScopeAdapter({ connection, providerId: 'test', adapterId: 'test', channelId: 'in', sampleRate: 10, frames: 2 });
  let delivered = false, fault;
  value = Infinity;
  await adapter.start({ signal: new AbortController().signal, onBatch: () => { delivered = true; }, onComplete: () => {}, onError: error => { fault = error; } });
  await new Promise(resolve => queueMicrotask(resolve));
  assert.equal(delivered, false); assert.match(fault.message, /bounds/);
  allowed = false; assert.throws(() => connection.snapshot(), /authorization ended/); assert.equal(connection.connected, false);
});
