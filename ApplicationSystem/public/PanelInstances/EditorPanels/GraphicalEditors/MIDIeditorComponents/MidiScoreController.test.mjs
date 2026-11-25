// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiScoreController.test.mjs
// These tests verify that rebuilding a MIDI score installs its pointer handlers after visible systems mount. They protect selection and editing from silently losing interaction during score-controller refactoring.
import assert from 'node:assert/strict';
import { createMidiScoreController } from './MidiScoreController.mjs';

// Use an already-computed empty layout so the test isolates pointer handler installation.
globalThis.window = {};
const rendererDiv = { parentElement: { clientWidth: 800 }, style: {}, innerHTML: '' };
const state = { rendererDiv, midiRoot: { clientWidth: 800 }, systemScrollFrame: null,
  scoreLayout: { height: 160 }, scoreFormatWidth: 668, currentNotesData: [] };
let pointerActionsRequested = 0;
const score = createMidiScoreController(state, { getSelection: () => ({ state: { ids: new Set() } }),
  updateInsertionCursor() {}, renderVisibleSystems() {}, scoreProfileStart: () => null, scoreProfileEnd() {},
  getPointerActions() { pointerActionsRequested++; return {}; } });
score.renderSheetMusic();
assert.equal(pointerActionsRequested, 1);
assert.equal(typeof rendererDiv.onpointerdown, 'function');
assert.equal(typeof rendererDiv.onpointermove, 'function');
assert.equal(typeof rendererDiv.onpointerup, 'function');
