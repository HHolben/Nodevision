// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiInteractiveSystemRenderer.test.mjs
// This test exercises system-level multistaff mounting, translated hit boxes and offscreen release using real VexFlow notation objects on a disposable drawing surface.
import test from 'node:test';
import assert from 'node:assert/strict';
import { VexFlow as VF } from '/lib/vexflow/build/esm/entry/vexflow.js';
import { createCelloStudyFixture } from './MidiMultiFixture.mjs';
import { parseMidiDocument } from './MidiDocument.mjs';
import { createMidiTrackVisibility } from './MidiTrackVisibility.mjs';
import { createInteractiveSystems } from './MidiInteractiveSystems.mjs';
import { renderInteractiveSystems } from './MidiInteractiveSystemRenderer.mjs';
import { midiToVexKey } from './MidiEditorHelpers.mjs';

test('mounting visible systems retains canonical hit identities and releases distant systems', () => {
  const oldDocument = globalThis.document, OldRenderer = VF.Renderer, oldWarn = console.warn;
  const group = { setAttribute() {}, appendChild() {}, style: {}, classList: { add() {} } };
  const ctx = new Proxy({}, { get(_, key) {
    if (key === 'measureText') return () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2, fontBoundingBoxAscent: 8, fontBoundingBoxDescent: 2 });
    if (key === 'openGroup') return () => group;
    if (key === 'getFont') return () => ({ family: 'Arial', size: 10, weight: 'normal', style: 'normal' });
    return () => ctx;
  } });
  function element() { return { dataset: {}, style: {}, children: [], appendChild(child) { this.children.push(child); }, set innerHTML(value) { this.children = []; } }; }
  globalThis.document = { getElementById: () => group, createElement: tag => tag === 'canvas' ? { getContext: () => ({ measureText: () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2, fontBoundingBoxAscent: 8, fontBoundingBoxDescent: 2 }) }) } : element() };
  VF.Renderer = class { static Backends = { SVG: 1 }; resize() {} getContext() { return ctx; } }; console.warn = () => {};
  try {
    const doc = parseMidiDocument(createCelloStudyFixture()), track = doc.tracks[0], visibility = createMidiTrackVisibility();
    const layout = createInteractiveSystems(doc, visibility, track, 400), host = element(); host.offsetTop = 0;
    const state = { midiDocument: doc, scoreTrack: track, trackVisibility: visibility, scoreWidth: 400, wrappedLayout: layout, rendererDiv: host,
      editorAreaDiv: { clientWidth: 400, clientHeight: layout.systemHeight, scrollLeft: 0, scrollTop: 0 },
      currentNotesData: doc.noteOrder.range(track, 0, doc.noteOrder.count(track)).map(note => ({ note, midi: note.on.data[1], duration: 'q' })) };
    const makeVexNote = (entry, index, clef) => new VF.StaveNote({ clef, keys: [midiToVexKey(entry.rest ? 60 : entry.midi)], duration: String(entry.duration || 'q').replace('d', '') + (entry.rest ? 'r' : '') });
    const actions = { makeVexNote, notationDuration: () => 'q', refreshNoteHighlights() {}, updateInsertionCursor() {} };
    renderInteractiveSystems(state, actions); const firstHosts = host.children.slice();
    assert.ok(state.mountedSystems.size <= 3); assert.ok(state.renderedNoteHitBoxes.length > 0);
    state.editorAreaDiv.scrollTop = layout.systems.at(-1).top; renderInteractiveSystems(state, actions);
    assert.ok(state.mountedSystems.has(layout.systems.length - 1));
    assert.ok(host.children.every(child => !firstHosts.includes(child)));
    assert.ok(state.renderedNoteHitBoxes.some(item => item.box.y >= layout.systems.at(-2).top));
  } finally { globalThis.document = oldDocument; VF.Renderer = OldRenderer; console.warn = oldWarn; }
});
