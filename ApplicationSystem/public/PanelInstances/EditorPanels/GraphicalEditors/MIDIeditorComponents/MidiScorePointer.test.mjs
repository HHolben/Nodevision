// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiScorePointer.test.mjs
// Verify notehead hit testing takes priority over overlapping rest bounds without disabling rest selection elsewhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import { installMidiScorePointerHandlers } from './MidiScorePointer.mjs';

test('a notehead wins over an overlapping rest, while a rest remains selectable', () => {
  const calls = [], rest = { id: 'rest', tick: 0, ticks: 12 };
  const state = {
    rendererDiv: { getBoundingClientRect: () => ({ left: 0, top: 0 }) }, midiRoot: { focus() {} },
    renderedNoteHitBoxes: [{ index: 0, box: { x: 100, y: 100, w: 12, h: 12 } }],
    renderedRestHitBoxes: [{ rest, box: { x: 90, y: 90, w: 50, h: 50 } }],
    currentNotesData: [{ note: { id: 1 }, rest: false }],
    midiDocument: { noteOrder: { insertionRank: () => 0 } },
  };
  const selection = { state: { ids: new Set() }, selectRest: () => calls.push('rest') };
  const actions = { midiCommandsActive: () => true, selection, isIndexSelected: () => false,
    selectSingleIndex: () => calls.push('note'), cursorSnapshotAt: () => ({}), previewNoteEntry() {},
    refreshNoteHighlights() {}, syncMIDIToolbarState() {} };
  installMidiScorePointerHandlers(state, actions);
  state.rendererDiv.onpointerdown({ button: 0, clientX: 106, clientY: 106 });
  assert.deepEqual(calls, ['note']);
  state.rendererDiv.onpointerdown({ button: 0, clientX: 130, clientY: 130 });
  assert.deepEqual(calls, ['note', 'rest']);
});
