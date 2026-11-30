// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiPublishedLayout.test.mjs
// Tests publication system boundaries and shared multistaff timing using the canonical MIDI document and fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMidiDocument } from './MidiDocument.mjs';
import { createCelloStudyFixture } from './MidiMultiFixture.mjs';
import { createMidiTrackVisibility } from './MidiTrackVisibility.mjs';
import { createPublishedLayout } from './MidiPublishedLayout.mjs';
import { measureBoundary } from './MidiMultiLayout.mjs';

test('published systems wrap complete measures on one shared staff timeline', () => {
  const doc = parseMidiDocument(createCelloStudyFixture()), visibility = createMidiTrackVisibility();
  const before = doc.notes.map(note => [note.on.tick, note.off.tick, note.on.data[1]]);
  const narrow = createPublishedLayout(doc, visibility, 400), wide = createPublishedLayout(doc, visibility, 1200);
  assert.ok(narrow.systems.length > wide.systems.length);
  assert.equal(narrow.systems[0].start, 0);
  assert.equal(narrow.systems.at(-1).end, narrow.timelineEnd);
  for (const [index, system] of narrow.systems.entries()) {
    assert.equal(system.staves.length, 2);
    assert.deepEqual(system.staves.map(staff => staff.clef), ['bass', 'treble']);
    assert.equal(system.start, measureBoundary(doc, system.start));
    if (index) assert.equal(system.start, narrow.systems[index - 1].end);
    assert.equal(system.tickForX(system.xForTick(system.start)), system.start);
    assert.equal(system.xForTick(system.start), 115);
    assert.equal(system.tickForX(115), system.start);
  }
  assert.deepEqual(doc.notes.map(note => [note.on.tick, note.off.tick, note.on.data[1]]), before);
});

test('hidden tracks do not produce publication staves or affect playback data', () => {
  const doc = parseMidiDocument(createCelloStudyFixture());
  const layout = createPublishedLayout(doc, { isVisible: track => track.index === 0 }, 500);
  assert.deepEqual(layout.staves.map(staff => staff.clef), ['bass']);
  assert.ok(doc.notes.some(note => note.track.index === 1));
  assert.equal(createPublishedLayout(doc, { isVisible: () => false }, 500).systems.length, 0);
});

test('publication compacts editor-only staff spacing while keeping lyric rows and ledger clearance', async () => {
  const { createMidiHistory } = await import('./MidiHistory.mjs');
  const doc = parseMidiDocument(createCelloStudyFixture()), visibility = createMidiTrackVisibility();
  const plain = createPublishedLayout(doc, visibility, 700);
  assert.ok(plain.systems[0].height < plain.height);
  const track = doc.tracks[0], history = createMidiHistory(doc);
  history.setVerses(track, [{id:'1',name:'One',visible:true},{id:'two',name:'Two',visible:true},{id:'three',name:'Three',visible:true}]);
  history.setLyric(track,null,0,'First',null,'1');
  const withLyrics = createPublishedLayout(doc, visibility, 700);
  assert.ok(withLyrics.systems[0].staves[0].height >= 115 + withLyrics.systems[0].staves[0].lyricOffset + 40 + 22);
  assert.equal(withLyrics.systems[0].staves[1].top,withLyrics.systems[0].staves[0].height);
});

test('an end-of-track exactly at a measure boundary does not invent an extra measure', () => {
  const doc = parseMidiDocument(createCelloStudyFixture()), layout = createPublishedLayout(doc, createMidiTrackVisibility(), 400);
  assert.equal(layout.timelineEnd, 3072);
  assert.equal(layout.systems.at(-1).end, 3072);
});
