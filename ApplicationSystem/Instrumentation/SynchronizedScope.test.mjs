// Nodevision/ApplicationSystem/Instrumentation/SynchronizedScope.test.mjs
// Verify common-clock simulated channels, independent phase, ordering and synchronized CSV timing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMockOscilloscope } from './MockOscilloscope.mjs';
import { createEngineeringWaveform, engineeringWaveformsCsv } from './EngineeringWaveform.mjs';

test('simulated scope emits two phase-related channels from the same frame clock', async () => {
  const scope = createMockOscilloscope({ sampleRate: 10000, maxFrames: 1000, trigger: { mode: 'immediate' }, channels: [
    { id: 'ch1', amplitudeVolts: 2, offsetVolts: 1, frequencyHz: 100, phaseDegrees: 0 },
    { id: 'ch2', amplitudeVolts: 1, offsetVolts: -1, frequencyHz: 100, phaseDegrees: 90 }
  ] });
  const config = scope.configuration.acquisition, result = [[], []], abort = new AbortController();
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
