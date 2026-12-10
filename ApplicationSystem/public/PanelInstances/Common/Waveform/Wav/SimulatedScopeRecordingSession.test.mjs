// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/SimulatedScopeRecordingSession.test.mjs
// This module verifies calibrated simulated voltage acquisition, explicit resampling, shared-channel provenance, and clipping refusal without physical devices.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulatedScopeRecordingSession } from './SimulatedScopeRecordingSession.mjs';

const settings = { sampleRate: 8000, frames: 80, selectedChannels: [0, 1], frequency: 400, amplitude: .5, unitsPerFullScale: 1, destinationRate: 16000, rateMode: 'resample' };
test('shared simulated scope channels retain calibrated timing through explicit conversion', async () => {
  let metadata, preview = 0;
  const session = createSimulatedScopeRecordingSession({ ...settings, onMetadata: value => { metadata = value; }, onSamples: batch => { preview += batch.channels[0].length; } });
  await session.start(); await session.closed; const result = session.takeResult();
  assert.equal(result.frames, 160); assert.equal(result.sampleRate, 16000); assert.equal(result.unit, 'normalized'); assert.equal(preview, 80);
  assert.equal(metadata.synchronization, 'source-declared shared acquisition'); assert.equal(metadata.units, 'V'); assert.equal(metadata.unitsPerFullScale, 1);
  assert.deepEqual(metadata.channels.map(channel => channel.channel), ['CH1', 'CH2']); assert.equal(metadata.sourceFrames, 80);
});
test('scope conversion refuses implicit time changes and over-range voltage', async () => {
  for (const change of [{ rateMode: 'preserve' }, { unitsPerFullScale: .1 }]) {
    const session = createSimulatedScopeRecordingSession({ ...settings, ...change }); await session.start(); await session.closed;
    assert.throws(() => session.takeResult(), change.rateMode ? /rates differ/ : /exceeds/);
  }
  assert.throws(() => createSimulatedScopeRecordingSession({ ...settings, selectedChannels: [2] }), /scope channels/);
});

test('a single CH2 capture preserves its source rate and channel identity', async () => {
  let metadata; const session = createSimulatedScopeRecordingSession({ ...settings, selectedChannels: [1], destinationRate: 8000, rateMode: 'preserve', onMetadata: value => { metadata = value; } });
  await session.start(); await session.closed; const result = session.takeResult();
  assert.equal(result.frames, 80); assert.equal(result.channels.length, 1); assert.ok(Math.abs(result.channels[0][0] - .5) < 1e-6);
  assert.equal(metadata.channels[0].channel, 'CH2'); assert.equal(metadata.synchronization, 'single channel'); assert.equal(metadata.resampling, 'none');
});
