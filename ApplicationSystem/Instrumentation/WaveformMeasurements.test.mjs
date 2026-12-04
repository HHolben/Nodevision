// Nodevision/ApplicationSystem/Instrumentation/WaveformMeasurements.test.mjs
// Numerical tests use independently known signals and arbitrary engineering timing.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngineeringWaveform, engineeringTime, engineeringWaveformCsv } from './EngineeringWaveform.mjs';
import { measureWaveform, measureCursors } from './WaveformMeasurements.mjs';

test('calibrated sine measurements and cursor differences use actual timing', () => {
  const samples = Float64Array.from({ length: 1000 }, (_, i) => 1 + Math.sin(2 * Math.PI * i / 100));
  const waveform = createEngineeringWaveform({ samples, interval: 1e-5, origin: -.002, channel: 'CH1' });
  samples[25] = 999;
  const m = measureWaveform(waveform);
  assert.ok(Math.abs(m.peakToPeak - 2) < 1e-12); assert.ok(Math.abs(m.mean - 1) < 1e-12);
  assert.ok(Math.abs(m.rms - Math.sqrt(1.5)) < 1e-12); assert.ok(Math.abs(m.acRms - Math.SQRT1_2) < 1e-12);
  assert.ok(Math.abs(m.frequency - 1000) < 1e-8); assert.ok(Math.abs(m.dutyCycle - .5) < 1e-10);
  assert.deepEqual(measureCursors(waveform, 0, 25), { deltaTime: .00025, deltaVoltage: 1 });
  assert.equal(engineeringTime(waveform, 200), 0);
  assert.match(engineeringWaveformCsv(waveform), /^channel,time_s,voltage_V\r\n"CH1",-0.002,1/);
});

test('square duty cycle, DC and insufficient data are explicit', () => {
  const square = createEngineeringWaveform({ samples: Float64Array.from({ length: 1000 }, (_, i) => i % 100 < 25 ? 2 : -2), interval: 1e-6, channel: 'CH2' });
  const m = measureWaveform(square); assert.ok(Math.abs(m.dutyCycle - .25) < 1e-10); assert.equal(m.peakToPeak, 4);
  const dc = measureWaveform(createEngineeringWaveform({ samples: new Float64Array([3, 3, 3]), interval: 1e-9, origin: -1e-9, channel: 'CH1' }));
  assert.equal(dc.frequency, null); assert.equal(dc.period, null); assert.equal(dc.dutyCycle, null); assert.equal(dc.rms, 3);
  assert.throws(() => createEngineeringWaveform({ samples: new Float64Array([NaN]), interval: 1e-9, channel: 'x' }));
});
