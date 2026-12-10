// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/WavRecordingRegistry.test.mjs
// This module verifies that toolbar and Layers focus resolve a single active WAV owner and cannot fall through to an ambiguous or disposed session.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeWavRecording, registerWavRecording } from './WavRecordingRegistry.mjs';
test('focus retains the last matching WAV owner without selecting a different duplicate', () => {
  const previous = globalThis.window, aCell = {}, bCell = {}, layers = {};
  const host = cell => ({ isConnected: true, closest: () => cell });
  globalThis.window = { NodevisionState: { currentMode: 'GraphicalEditing', activeEditorFilePath: 'same.wav' }, activeCell: aCell };
  try {
    const a = {}, b = {}, removeA = registerWavRecording(host(aCell), 'same.wav', a), removeB = registerWavRecording(host(bCell), 'same.wav', b);
    assert.equal(activeWavRecording(), a); window.activeCell = layers; assert.equal(activeWavRecording(), a);
    window.activeCell = bCell; assert.equal(activeWavRecording(), b); window.activeCell = layers; assert.equal(activeWavRecording(), b);
    removeB(); assert.equal(activeWavRecording(), null); window.activeCell = aCell; assert.equal(activeWavRecording(), a); window.NodevisionState.currentMode = 'HTMLediting'; assert.equal(activeWavRecording(), null);
    removeA(); window.NodevisionState.currentMode = 'GraphicalEditing'; assert.equal(activeWavRecording(), null);
  } finally { globalThis.window = previous; }
});
