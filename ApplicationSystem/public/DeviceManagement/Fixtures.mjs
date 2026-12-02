// Nodevision/ApplicationSystem/public/DeviceManagement/Fixtures.mjs
// This module supplies deterministic examples of diverse device descriptors without accessing hardware.

// Deterministic examples contain no real device identifiers or connections.
const cap = id => ({ id, support: 'adapter' });
const channel = (id, direction, capability, kind, extra = {}) => ({
  id, direction, capabilities: [cap(capability)], representation: { kind }, ...extra
});
const sampled = (id, direction, capability, quantity, unit) => channel(id, direction, capability, 'sampled-signal', {
  quantity, unit, physicalSignal: 'analog', timing: { mode: 'uniform', sampleRate: 48000 }
});
const make = (id, origin, classifications, channels, extra = {}) => ({
  schemaVersion: '1.0', identity: { runtimeId: `fixture-${id}`, providerId: 'fixture.provider' },
  name: id, origin, classifications, capabilities: [], channels, ...extra
});

export function deviceFixtures() {
  return [
    make('microphone', 'physical', ['device.audio.microphone'], [sampled('audio', 'input', 'acquisition.sampled-signal', 'pressure', 'Pa')]),
    make('speaker', 'physical', ['device.audio.speaker'], [sampled('audio', 'output', 'generation.sampled-signal', 'pressure', 'Pa')]),
    make('webcam', 'physical', ['device.optical.camera', 'device.audio.microphone'], [sampled('audio', 'input', 'acquisition.sampled-signal', 'pressure', 'Pa'), channel('video', 'input', 'acquisition.video', 'video')]),
    make('oscilloscope', 'physical', ['device.measurement.oscilloscope'], [sampled('ch1', 'input', 'acquisition.sampled-signal', 'voltage', 'V'), sampled('ch2', 'input', 'acquisition.sampled-signal', 'voltage', 'V')]),
    make('awg', 'physical', ['device.measurement.arbitrary-waveform-generator'], [sampled('out', 'output', 'generation.sampled-signal', 'voltage', 'V')]),
    make('arduino', 'physical', ['device.embedded.microcontroller', 'device.measurement.data-acquisition'], [channel('gpio', 'bidirectional', 'acquisition.discrete', 'discrete')], { metadata: { firmwareDefinesCapabilities: true } }),
    make('motor-controller', 'physical', ['device.mechatronic.motor-controller'], [channel('feedback', 'input', 'acquisition.scalar', 'scalar', { quantity: 'angular-velocity', unit: 'rad/s' }), channel('command', 'output', 'actuation.control', 'command')]),
    make('robotic-arm', 'physical', ['device.mechatronic.robotic-manipulator'], [channel('position', 'input', 'acquisition.spatial', 'spatial'), channel('move', 'output', 'actuation.control', 'command')]),
    make('virtual-knob', 'virtual', ['device.human.knob'], [channel('value', 'input', 'acquisition.scalar', 'scalar', { range: { min: 0, max: 1 } })]),
    make('virtual-lamp', 'virtual', ['device.optical.indicator-lamp'], [channel('on', 'output', 'transmission.discrete', 'boolean')]),
    make('simulated-generator', 'simulated', ['device.measurement.function-generator'], [sampled('out', 'output', 'generation.sampled-signal', 'voltage', 'V')]),
    make('composite', 'virtual', ['device.measurement.oscilloscope'], [], { composition: { components: [{ runtimeId: 'fixture-oscilloscope', role: 'source' }, { runtimeId: 'fixture-virtual-knob', role: 'control' }] } }),
    make('unknown', 'physical', ['device.unclassified'], []),
    make('multi-transport', 'physical', ['device.communication'], [], { transports: ['transport.usb', 'transport.network'] })
  ];
}
