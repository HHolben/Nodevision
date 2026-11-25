// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Layers/WaveformAssignments.test.mjs
// This module verifies inert waveform source and destination assignments, compatibility, isolation, conflicts, disposal, and sample preservation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChannel, channelRaw } from '../Channel.mjs';
import { createDocument } from '../Document.mjs';
import { createWaveformLayers } from './WaveformLayers.mjs';
import { listWaveformDestinations, validateDestination, describeDestination } from './WaveformDestinations.mjs';
const makeDoc = () => createDocument({ id: 'same-file', title: 'stereo.wav', channels: ['','', 'V'].map((unit,i) => createChannel({ id: `c${i}`, name: `Channel ${i+1}`, samples: new Int16Array([i, 10]), timing: { rate: 1000 }, calibration: { unit, multiplier: .1 } })) });
const left = { destinationId: 'system-audio', channelId: 'left' }, right = { destinationId: 'system-audio', channelId: 'right' }, none = { destinationId: 'none', channelId: null };
test('source catalog resolves only its own session and reassignment is atomic', () => {
  const doc = makeDoc(), a = createWaveformLayers(doc), b = createWaveformLayers(doc), id = a.selected(), channels = a.sources()[0].channels;
  assert.equal(channels.length, 3); assert.equal(a.sources()[0].name, 'stereo.wav');
  const original = a.list()[0], ref = a.sourceReference('c1'); a.transform(id, { amplitudeScale: 2 }); a.assignSource(id, ref);
  assert.equal(a.resolve(a.list()[0].source), doc.channels[1]); assert.equal(a.list()[0].name, original.name); assert.equal(a.list()[0].transform.amplitudeScale, 2);
  assert.throws(() => a.assignSource(id, b.sourceReference('c1'))); assert.throws(() => b.resolve(ref));
  a.transform(id, { signalOffset: 3 }); assert.throws(() => a.assignSource(id, a.sourceReference('c2')), /different units/);
  assert.equal(a.list()[0].source.channelId, 'c1'); assert.equal(channelRaw(doc.channels[1], 1), 10);
  a.dispose(); assert.throws(() => a.resolve(ref), /disposed/); assert.equal(b.resolve(b.sourceReference('c1')), doc.channels[1]);
  const replacement = createWaveformLayers(makeDoc()); assert.throws(() => replacement.resolve(ref));
});
test('assignments are inert, independent, conflict-aware and reset on duplication', () => {
  const layers = createWaveformLayers(makeDoc()), first = layers.selected(), second = layers.list()[1].id;
  let events = []; layers.subscribe(event => events.push(event.kind));
  assert.equal(layers.list()[0].destination.destinationId, 'none'); layers.assignDestination(first, left);
  const state = layers.destinationStatus(first); assert.equal(state.valid, true); assert.equal(state.compatibility, 'unknown'); assert.equal(state.availability, 'unknown');
  assert.equal(state.executionImplemented, false); assert.equal(state.authorization, 'not-requested'); assert.equal(state.active, 'not-executing'); assert.deepEqual(events, ['destination']);
  layers.assignDestination(second, left); assert.equal(layers.destinationStatus(first).conflict, 'unresolved'); assert.deepEqual(layers.destinationStatus(first).conflicts, [second]);
  layers.assignDestination(second, right); assert.equal(layers.destinationStatus(first).conflict, 'none');
  const copy = layers.duplicate(first); assert.equal(layers.list().find(item => item.id === copy).destination.destinationId, 'none');
  layers.assignDestination(first, none); assert.equal(layers.destinationStatus(first).compatibility, 'not-applicable');
  assert.throws(() => layers.assignDestination(first, { destinationId: 'system-audio', channelId: 'center' })); assert.equal(layers.list()[0].destination.destinationId, 'none');
  assert.throws(() => validateDestination({ destinationId: 'unknown', channelId: null })); assert.equal(listWaveformDestinations()[1].channels.length, 2);
});
test('compatibility uses effective signal and treats unknown and unavailable distinctly', () => {
  const layers = createWaveformLayers(makeDoc()), id = layers.selected(); layers.assignDestination(id, left);
  const before = layers.destinationStatus(id); layers.transform(id, { displayOffset: 50 }); assert.deepEqual(layers.destinationStatus(id).effective, before.effective);
  layers.transform(id, { amplitudeScale: 2, signalOffset: 1, timeScale: 2 }); const next = layers.destinationStatus(id);
  assert.equal(next.effective.rate, 500); assert.equal(next.effective.extrema.max, 3);
  layers.transform(id, { signalOffset: 0, displayOffset: 0 }); layers.assignSource(id, layers.sourceReference('c2')); assert.equal(layers.destinationStatus(id).compatibility, 'incompatible');
});
test('test-only descriptors report unavailable and unknown capabilities without executing', () => {
  const signal = createWaveformLayers(makeDoc()).signal('layer-1');
  const testDestination = { id: 'test', channels: [{ id: '1' }], availability: 'unavailable', executionImplemented: false, capabilities: { complete: true, acceptedUnits: [''], sampleRates: { min: 1, max: 2000 }, amplitude: { min: -2, max: 2 }, mixing: null } };
  const status = describeDestination({ destinationId: 'test', channelId: '1' }, signal, [], null, [testDestination]);
  assert.equal(status.valid, true); assert.equal(status.compatibility, 'compatible'); assert.equal(status.availability, 'unavailable'); assert.equal(status.executionImplemented, false); assert.equal(status.active, 'not-executing');
});
