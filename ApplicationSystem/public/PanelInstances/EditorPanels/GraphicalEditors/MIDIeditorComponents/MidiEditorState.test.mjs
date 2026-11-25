// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorState.test.mjs
// These tests verify that independent MIDI editor instances receive separate mutable document, playback, and score state. They protect against cross-document sharing during workspace tab changes.
import assert from 'node:assert/strict';
import { createMidiEditorState } from './MidiEditorState.mjs';

// Changes to one editor must not alter another editor's arrays, maps, or transport.
const first = createMidiEditorState(), second = createMidiEditorState();
first.currentNotesData.push({ note: { id: 1 } });
first.mountedSystems.set(0, { host: {} });
first.trackSelections.set('track', { ids: [1] });
first.playbackState.status = 'playing';
assert.equal(second.currentNotesData.length, 0);
assert.equal(second.mountedSystems.size, 0);
assert.equal(second.trackSelections.size, 0);
assert.equal(second.playbackState.status, 'stopped');
