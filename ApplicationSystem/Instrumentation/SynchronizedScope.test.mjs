// Nodevision/ApplicationSystem/Instrumentation/SynchronizedScope.test.mjs
// Verify common-clock simulated channels, independent phase, ordering and synchronized CSV timing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMockOscilloscope } from './MockOscilloscope.mjs';
import { createSimulatedSampledSignalAdapter } from '../public/DeviceManagement/SimulatedSampledSignalAdapter.mjs';
import { createEngineeringWaveform, engineeringWaveformsCsv } from './EngineeringWaveform.mjs';

test('simulated scope emits two phase-related channels from the same frame clock', async () => {
  const scope = createMockOscilloscope({ sampleRate: 10000, maxFrames: 1000, trigger: { mode: 'immediate' }, channels: [
    { id: 'ch1', amplitudeVolts: 2, offsetVolts: 1, frequencyHz: 100, phaseDegrees: 0 },
    { id: 'ch2', amplitudeVolts: 1, offsetVolts: -1, frequencyHz: 100, phaseDegrees: 90 }
  ] });
  const config = scope.configuration.acquisition, result = [[], []], abort = new AbortController();
  assert.deepEqual(scope.configuration.calibrations.map(({ gain, offsetVolts }) => ({ gain, offsetVolts })), [{ gain: 2, offsetVolts: 1 }, { gain: 1, offsetVolts: -1 }]);
  await new Promise((resolve, reject) => {
    scope.adapter.start({ config, signal: abort.signal, onError: reject, onComplete: resolve, onBatch(batch) {
      try { assert.deepEqual(batch.channelIds, ['ch1', 'ch2']); assert.equal(batch.startFrame, result[0].length); for (let i = 0; i < 2; i++) result[i].push(...batch.channels[i]); }
      catch (error) { abort.abort(); reject(error); }
    } }).catch(reject);
  });
  assert.deepEqual(result.map(values => values.length), [1000, 1000]);
  for (let i = 0; i < 1000; i++) {
    assert.ok(Math.abs(result[0][i] - (1 + 2 * Math.sin(2 * Math.PI * i / 100))) < 1e-6);
    assert.ok(Math.abs(result[1][i] - (-1 + Math.cos(2 * Math.PI * i / 100))) < 1e-6);
  }
  const waves = result.map((values, index) => createEngineeringWaveform({ samples: Float32Array.from(values), interval: 1 / config.sampleRate, origin: 0, channel: `CH${index + 1}`, metadata: { gain: 1, offsetVolts: 0 } }));
  const rows = engineeringWaveformsCsv(waves).trim().split('\r\n');
  assert.equal(rows.length, 2001); assert.match(rows[1], /^"CH1",0,/); assert.match(rows[1001], /^"CH2",0,/);
  assert.throws(() => engineeringWaveformsCsv([waves[0], { ...waves[1], origin: 1 }]), /share timing/);
});

test('simulated acquisition rejects frame positions that cannot be represented exactly', async () => {
  const adapter = createSimulatedSampledSignalAdapter({ providerId: 'test', adapterId: 'test', signals: [{ shape: 'sine', amplitude: 1, frequency: 1 }], frameOffset: Number.MAX_SAFE_INTEGER });
  const config = { channelIds: ['ch1'], sampleRate: 1000, maxFrames: 2, encoding: 'float32', unit: 'V' };
  assert.throws(() => adapter.validate(config, { descriptor: { origin: 'simulated' } }), /compatible/);
  await assert.rejects(adapter.start({ config, signal: new AbortController().signal }), /safe integer/);
});

test('one reviewed edge trigger aligns both channels and preserves pretrigger timing', async () => {
  for (const mode of ['rising', 'falling']) {
    const scope = createMockOscilloscope({ sampleRate: 10000, maxFrames: 100, trigger: { mode, thresholdVolts: 0, pretriggerFrames: 20, timeoutFrames: 10000 }, channels: [
      { id: 'ch1', amplitudeVolts: 1, offsetVolts: 0, frequencyHz: 100 },
      { id: 'ch2', amplitudeVolts: 1, offsetVolts: 0, frequencyHz: 100, phaseDegrees: 90 }
    ] });
    const config = scope.configuration.acquisition, result = [[], []];
    assert.equal(config.timing.origin, -.002);
    await new Promise((resolve, reject) => scope.adapter.start({ config, signal: new AbortController().signal, onError: reject, onComplete: resolve, onBatch: batch => batch.channels.forEach((values, index) => result[index].push(...values)) }).catch(reject));
    assert.equal(result[0].length, 100); assert.equal(result[1].length, 100);
    assert.ok(mode === 'rising' ? result[0][19] < 0 && result[0][20] >= 0 : result[0][19] >= 0 && result[0][20] < 0);
    assert.ok(mode === 'rising' ? result[1][20] > .99 : result[1][20] < -.99);
  }
  const timeout = createMockOscilloscope({ sampleRate: 1000, maxFrames: 10, trigger: { mode: 'rising', thresholdVolts: 2, pretriggerFrames: 2, timeoutFrames: 100 }, channels: [{ id: 'ch1', amplitudeVolts: 1, offsetVolts: 0, frequencyHz: 10 }] });
  assert.throws(() => timeout.adapter.start({ config: timeout.configuration.acquisition }), /timed out/);
  const rounded = createMockOscilloscope({ sampleRate: 1002, maxFrames: 10, trigger: { mode: 'rising', thresholdVolts: 0, pretriggerFrames: 2, timeoutFrames: 100 }, channels: [{ id: 'ch1', amplitudeVolts: 1, offsetVolts: 0, frequencyHz: 10 }] });
  assert.equal(rounded.configuration.acquisition.sampleRate, 1002);
  assert.throws(() => rounded.adapter.validate({ ...rounded.configuration.acquisition, timing: { interval: 1 / 1000, origin: 0 } }, { descriptor: { origin: 'simulated' } }), /reviewed/);
});
