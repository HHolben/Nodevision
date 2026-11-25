// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Layers/WaveformLayers.test.mjs
// This module tests transient waveform layer identity, source resolution, independent presentation state, session isolation, and source preservation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChannel, channelRaw } from '../Channel.mjs';
import { createDocument } from '../Document.mjs';
import { createWaveformLayers } from './WaveformLayers.mjs';
const makeDoc = count => createDocument({ id: 'audio', title: 'file.wav', channels: Array.from({ length: count }, (_, i) => createChannel({ id: `c${i}`, name: `Channel ${i + 1}`, samples: new Int16Array([i, 12]), timing: { rate: 48000 } })) });
test('default layers and presentation edits retain shared original channels', () => {
  for (const count of [1, 2, 4]) { const doc = makeDoc(count), layers = createWaveformLayers(doc); assert.equal(layers.list().length, count); assert.equal(layers.selected(), 'layer-1'); assert.ok(layers.list().every(l => l.visible)); assert.equal(layers.resolve(layers.list()[0].source), doc.channels[0]); }
  const doc = makeDoc(2), layers = createWaveformLayers(doc), id = layers.selected(), original = layers.resolve(layers.list()[0].source);
  layers.rename(id, 'Reference'); layers.color(id, '#ff0099'); layers.visibility(id, false); const copy = layers.duplicate(id);
  assert.equal(layers.resolve(layers.list().find(l => l.id === copy).source), original); layers.rename(copy, 'Copy'); layers.visibility(copy, true);
  assert.equal(layers.list()[0].name, 'Reference'); assert.equal(layers.list()[0].visible, false); assert.equal(channelRaw(original, 1), 12);
  layers.move(copy, -1); assert.equal(layers.list()[1].id, copy); layers.select(copy); layers.remove(copy); assert.notEqual(layers.selected(), copy); assert.equal(doc.channels.length, 2);
  for (const l of layers.list()) layers.remove(l.id); assert.equal(layers.selected(), null); assert.deepEqual(layers.list(), []); assert.equal(channelRaw(original, 1), 12);
});
test('invalid sources and updates fail and sessions remain independent', () => {
  const doc = makeDoc(1), a = createWaveformLayers(doc), b = createWaveformLayers(doc);
  assert.throws(() => a.create({ documentId: 'other', channelId: 'c0' })); assert.throws(() => a.create({ documentId: 'audio', channelId: 'missing' }));
  assert.throws(() => a.select('missing')); assert.throws(() => a.color('layer-1', 'red')); assert.throws(() => a.rename('layer-1', ' '));
  a.visibility('layer-1', false); assert.equal(b.list()[0].visible, true);
});
test('provider registry follows active editor and cleans up independent owners', async () => {
  const { activeWaveformProvider, registerWaveformProvider } = await import('./WaveformLayerRegistry.mjs');
  const oldWindow = globalThis.window; const oldEvent = globalThis.Event;
  const aCell = {}, bCell = {}, host = cell => ({ isConnected: true, closest: () => cell });
  globalThis.window = { NodevisionState: { currentMode: 'GraphicalEditing', activeEditorFilePath: 'a.wav' }, activeCell: aCell, dispatchEvent() {} };
  try {
    const a = {}, b = {}; const removeA = registerWaveformProvider(host(aCell), 'a.wav', a); const removeB = registerWaveformProvider(host(bCell), 'b.wav', b);
    assert.equal(activeWaveformProvider(), a); window.NodevisionState.activeEditorFilePath = 'b.wav'; window.activeCell = bCell;
    assert.equal(activeWaveformProvider(), b); removeA(); assert.equal(activeWaveformProvider(), b);
    window.NodevisionState.currentMode = 'MIDIediting'; assert.equal(activeWaveformProvider(), null); removeB();
  } finally { globalThis.window = oldWindow; globalThis.Event = oldEvent; }
});
