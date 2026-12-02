// Nodevision/scripts/benchmark-midi-m22.mjs
// This script measures canonical parsing, shared publication layout and serialization on deterministic long-score fixtures without modifying Notebook files.
import { performance } from 'node:perf_hooks';
import { longScoreFixture } from './midi-m22-fixtures.mjs';
import { parseMidiDocument, serializeMidiDocument } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.mjs';
import { createPublishedLayout } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiPublishedLayout.mjs';
import { createMidiHistory } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiHistory.mjs';

const visibility = { isVisible: () => true }, results = [];
for (const tracks of [1, 3]) for (const measures of [8, 32, 128, 512, 1024]) {
  const buffer = longScoreFixture(measures, tracks), t0 = performance.now(), doc = parseMidiDocument(buffer), t1 = performance.now();
  const layout = createPublishedLayout(doc, visibility, 800), t2 = performance.now();
  const history = createMidiHistory(doc), track = doc.tracks[0], notes = doc.noteOrder.range(track, 0, doc.noteOrder.count(track));
  const editMs = [];
  for (const note of [notes[0], notes[Math.floor(notes.length / 2)], notes.at(-1)]) {
    const start = performance.now(); history.edit([{ note, pitch: note.on.data[1] + 1 }]); editMs.push(+(performance.now() - start).toFixed(2));
  }
  const reflowStart = performance.now(); createPublishedLayout(doc, visibility, 550); const reflowEnd = performance.now();
  const saved = serializeMidiDocument(doc), reopened = parseMidiDocument(saved), t3 = performance.now();
  results.push({ tracks, measures, bytes: buffer.byteLength, notes: doc.notes.length, systems: layout.systems.length,
    parseMs: +(t1 - t0).toFixed(2), layoutMs: +(t2 - t1).toFixed(2), editMs, reflowMs: +(reflowEnd - reflowStart).toFixed(2),
    saveReopenMs: +(t3 - reflowEnd).toFixed(2), reopenedNotes: reopened.notes.length, heapUsedMiB: +(process.memoryUsage().heapUsed / 1048576).toFixed(1) });
}
console.log(JSON.stringify({ node: process.version, platform: process.platform, arch: process.arch, results }, null, 2));
