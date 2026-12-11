// Nodevision/ApplicationSystem/Instrumentation/client/LiveRecordingPreview.test.mjs
// These tests cover bounded preview updates and rejection of stale acquisition callbacks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { createLiveRecordingPreview } from './LiveRecordingPreview.mjs';

test('preview renders channel activity and rejects callbacks from discarded acquisitions', async () => {
  let strokes = 0;
  const context = { clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() { strokes++; } };
  const canvas = { width: 8, height: 40, getContext: () => context }, info = { textContent: '' };
  const preview = createLiveRecordingPreview({ getElementById: id => id === 'live-waveform' ? canvas : info });
  const old = preview.start({ channels: 2, sampleRate: 10, maxFrames: 100 });
  preview.append({ startFrame: 0, channels: [Float32Array.of(.2, .3), Float32Array.of(-1, .1)] }, old);
  await delay(120);
  assert.match(info.textContent, /^2 samples\/channel/); assert.match(info.textContent, /channel 2 peak 1.000 \(full scale; possible clipping\), RMS 0.711/); assert.equal(strokes, 1);
  const current = preview.start({ channels: 1, sampleRate: 10, maxFrames: 100 });
  preview.clear(old);
  preview.append({ startFrame: 0, channels: [Float32Array.of(.8)] }, old);
  preview.append({ startFrame: 0, channels: [Float32Array.of(.4)] }, current);
  await delay(120); assert.match(info.textContent, /^1 samples\/channel/); assert.match(info.textContent, /peak 0.400/);
  preview.clear(); preview.append({ startFrame: 1, channels: [Float32Array.of(.9)] }, current);
  await delay(120); assert.equal(info.textContent, 'No live acquisition.'); assert.equal(strokes, 2);
});

test('a voltage-scaled preview displays the calibrated peak while retaining normalized drawing', async () => {
  const context = { clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {} };
  const canvas = { width: 8, height: 40, getContext: () => context }, info = { textContent: '' };
  const preview = createLiveRecordingPreview({ getElementById: id => id === 'live-waveform' ? canvas : info });
  const token = preview.start({ channels: 1, sampleRate: 8000, maxFrames: 16, unitsPerFullScale: 2 });
  preview.append({ startFrame: 0, channels: [Float32Array.of(-.5, .25)] }, token); await delay(120);
  assert.match(info.textContent, /peak 0.500/); assert.match(info.textContent, /calibrated peak 1.000 V/); preview.clear();
});

test('exact-zero runs are counted across batches without classifying silence as a fault', async () => {
  const context = { clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {} };
  const canvas = { width: 8, height: 40, getContext: () => context }, info = { textContent: '' };
  const preview = createLiveRecordingPreview({ getElementById: id => id === 'live-waveform' ? canvas : info });
  const token = preview.start({ channels: 2, sampleRate: 1000, maxFrames: 20 });
  preview.append({ startFrame: 0, channels: [Float32Array.of(.1, 0, 0), Float32Array.of(0, .1, 0)] }, token);
  preview.append({ startFrame: 3, channels: [Float32Array.of(0, 0, .2), Float32Array.of(0, .1, .2)] }, token);
  await delay(120);
  assert.match(info.textContent, /channel 1.*longest exact-zero run 4.00 ms/);
  assert.match(info.textContent, /channel 2.*longest exact-zero run 2.00 ms/);
  assert.doesNotMatch(info.textContent, /fault|dropout/i); preview.clear();
});
