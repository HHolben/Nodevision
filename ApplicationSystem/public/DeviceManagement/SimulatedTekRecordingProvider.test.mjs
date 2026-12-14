// Nodevision/ApplicationSystem/public/DeviceManagement/SimulatedTekRecordingProvider.test.mjs
// This module verifies calibrated Tektronix recording with synthetic responses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSimulatedTekRecordingProvider } from './SimulatedTekRecordingProvider.mjs';
import { createRecordingSourceSelection } from '../PanelInstances/Common/Waveform/Wav/RecordingSourceSelection.mjs';
import { createReviewedRecordingController } from '../PanelInstances/Common/Waveform/Wav/ReviewedRecordingController.mjs';
import { createWavRecordingDocument } from '../PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
import { encodeWav } from '../PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { decodeWav } from '../PanelInstances/Common/Waveform/Wav/DecodeWav.mjs';
import { channelRaw } from '../PanelInstances/Common/Waveform/Channel.mjs';

test('a 250 MHz stopped waveform can be applied to an empty WAV with explicit timing adoption', async () => {
  const tek = createSimulatedTekRecordingProvider(), selection = createRecordingSourceSelection({ catalog: tek.catalog });
  const doc = createWavRecordingDocument({ id: 'fast.wav', bytes: encodeWav({ sampleRate: 48000, channels: [new Float32Array()] }), diskRevision: 'initial' });
  let resolve; const completed = new Promise(done => { resolve = done; });
  const controller = createReviewedRecordingController(doc, { provider: tek.createProvider(), onChange: update => { if (update.state === 'review' || (update.state === 'idle' && update.reason)) resolve(update); } });
  try {
    selection.select(tek.catalog.list()[0].id);
    const settings = tek.configure({ sampleRate: 250000000, duration: .0004, destination: 0, mode: 'append', startFrame: 0, unitsPerFullScale: 2, rateMode: 'preserve', adoptSampleRate: true }, selection.snapshot());
    controller.prepare(settings); await controller.approve(); const outcome = await Promise.race([completed, new Promise((_, reject) => setTimeout(() => reject(Error('Capture timed out')), 2000))]);
    assert.equal(outcome.state, 'review', outcome.reason); controller.apply(); assert.deepEqual(doc.format, { sampleRate: 250000000, channels: 1, frames: 100000 });
    assert.equal(doc.undo(), true); assert.equal(doc.format.sampleRate, 48000); assert.equal(doc.redo(), true); assert.equal(doc.format.sampleRate, 250000000);
  } finally { controller.dispose(); doc.dispose(); selection.dispose(); tek.dispose(); }
});

test('DMS inventory and reviewed shared Tek adapter produce calibrated WAV samples using only fake replies', async () => {
  const tek = createSimulatedTekRecordingProvider(), selection = createRecordingSourceSelection({ catalog: tek.catalog });
  const doc = createWavRecordingDocument({ id: 'simulated.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array(0)] }), diskRevision: 'initial' });
  let done, metadata, previewSamples = 0;
  const completed = new Promise(resolve => { done = resolve; });
  const controller = createReviewedRecordingController(doc, { provider: tek.createProvider(), onChange: update => { if (update.state === 'review' || (update.state === 'idle' && update.reason)) done(update); },
    onSamples: batch => { previewSamples += batch.channels[0].length; }, onMetadata: value => { metadata = value; } });
  try {
    const [choice] = tek.catalog.list(); assert.equal(choice.origin, 'simulated'); assert.deepEqual(choice.channels, ['ch1', 'ch2']);
    selection.select(choice.id); selection.selectChannels([1]);
    const settings = tek.configure({ sampleRate: 8000, duration: .016, destination: 0, mode: 'append', startFrame: 0, unitsPerFullScale: 2, rateMode: 'preserve' }, selection.snapshot());
    const denied = controller.prepare(settings); assert.deepEqual(denied.channels, ['ch2']); controller.deny();
    assert.equal(doc.format.frames, 0); assert.equal(previewSamples, 0);
    const review = controller.prepare(settings); assert.deepEqual(review.channels, ['ch2']); assert.equal(review.lifetime, 'once');
    assert.equal(previewSamples, 0); await controller.approve(); const result = await completed;
    assert.equal(result.state, 'review', result.reason); assert.equal(previewSamples, 128); assert.equal(metadata.sourceDevice, 'Simulated Tektronix DPO2004B');
    assert.equal(metadata.sourceTimeOrigin, -.004); assert.equal(metadata.calibration.yMultiplier, .01);
    controller.apply(); assert.equal(doc.format.frames, 128); assert.equal(doc.undo(), true); assert.equal(doc.format.frames, 0); assert.equal(doc.redo(), true);
    let saved; await doc.save(async ({ bytes }) => { saved = bytes; return { diskRevision: 'saved' }; });
    const decoded = decodeWav(saved); assert.equal(channelRaw(decoded.channels[0], 20), 16384);
  } finally { controller.dispose(); doc.dispose(); selection.dispose(); tek.dispose(); }
});

test('a changed WAV invalidates a pending simulated DMS review before acquisition', async () => {
  const tek = createSimulatedTekRecordingProvider(), selection = createRecordingSourceSelection({ catalog: tek.catalog });
  const doc = createWavRecordingDocument({ id: 'changed.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array(0)] }), diskRevision: 'initial' });
  let delivered = 0; const controller = createReviewedRecordingController(doc, { provider: tek.createProvider(), onSamples: () => { delivered++; } });
  try {
    selection.select(tek.catalog.list()[0].id);
    const settings = tek.configure({ sampleRate: 8000, duration: .016, destination: 0, mode: 'append', startFrame: 0, unitsPerFullScale: 2, rateMode: 'preserve' }, selection.snapshot());
    controller.prepare(settings); doc.commit({ sampleRate: 8000, unit: 'normalized', channels: [new Float32Array([.5])] }, { mode: 'append', startFrame: 0, mapping: [{ source: 0, destination: 0 }] });
    await assert.rejects(controller.approve(), /WAV changed/); assert.equal(delivered, 0); assert.equal(doc.format.frames, 1);
  } finally { controller.dispose(); doc.dispose(); selection.dispose(); tek.dispose(); }
});

test('simulated reviewed scope conversion resamples only when explicitly selected', async () => {
  const tek = createSimulatedTekRecordingProvider(), selection = createRecordingSourceSelection({ catalog: tek.catalog });
  const doc = createWavRecordingDocument({ id: 'resampled.wav', bytes: encodeWav({ sampleRate: 16000, channels: [new Float32Array(0)] }), diskRevision: 'initial' });
  let done, metadata; const completed = new Promise(resolve => { done = resolve; });
  const controller = createReviewedRecordingController(doc, { provider: tek.createProvider(), onMetadata: value => { metadata = value; },
    onChange: update => { if (update.state === 'review' || (update.state === 'idle' && update.reason)) done(update); } });
  try {
    selection.select(tek.catalog.list()[0].id);
    const settings = tek.configure({ sampleRate: 8000, duration: .016, destination: 0, mode: 'append', startFrame: 0, unitsPerFullScale: 2, rateMode: 'resample' }, selection.snapshot());
    controller.prepare(settings); await controller.approve(); const outcome = await completed; assert.equal(outcome.state, 'review', outcome.reason);
    assert.equal(metadata.rateMode, 'resample'); assert.equal(metadata.sourceSampleRate, 8000); assert.equal(metadata.destinationSampleRate, 16000);
    controller.apply(); assert.equal(doc.format.frames, 256);
  } finally { controller.dispose(); doc.dispose(); selection.dispose(); tek.dispose(); }
});

test('failed scope conversion releases its review so a corrected acquisition can be prepared', async () => {
  const tek = createSimulatedTekRecordingProvider(), selection = createRecordingSourceSelection({ catalog: tek.catalog });
  const doc = createWavRecordingDocument({ id: 'retry.wav', bytes: encodeWav({ sampleRate: 16000, channels: [new Float32Array(0)] }), diskRevision: 'initial' });
  let resolveUpdate; const controller = createReviewedRecordingController(doc, { provider: tek.createProvider(), onChange: update => {
    if ((update.state === 'review' || (update.state === 'idle' && update.reason)) && resolveUpdate) { const done = resolveUpdate; resolveUpdate = null; done(update); }
  } });
  try {
    selection.select(tek.catalog.list()[0].id);
    const settings = tek.configure({ sampleRate: 8000, duration: .016, destination: 0, mode: 'append', startFrame: 0, unitsPerFullScale: 2, rateMode: 'preserve' }, selection.snapshot());
    let settled = new Promise(resolve => { resolveUpdate = resolve; }); controller.prepare(settings); await controller.approve();
    const failure = await settled; assert.equal(failure.state, 'idle'); assert.match(failure.reason, /rates differ/); assert.equal(doc.format.frames, 0);
    settled = new Promise(resolve => { resolveUpdate = resolve; }); controller.prepare({ ...settings, rateMode: 'resample' }); await controller.approve();
    const success = await settled; assert.equal(success.state, 'review', success.reason); controller.apply(); assert.equal(doc.format.frames, 256);
  } finally { controller.dispose(); doc.dispose(); selection.dispose(); tek.dispose(); }
});
