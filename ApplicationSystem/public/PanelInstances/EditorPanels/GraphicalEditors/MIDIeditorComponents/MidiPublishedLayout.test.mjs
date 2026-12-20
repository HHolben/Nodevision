// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiPublishedLayout.test.mjs
// Tests publication system boundaries and shared multistaff timing using the canonical MIDI document and fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMidiDocument } from './MidiDocument.mjs';
import { createCelloStudyFixture } from './MidiMultiFixture.mjs';
import { createMidiTrackVisibility } from './MidiTrackVisibility.mjs';
import { createPublishedLayout } from './MidiPublishedLayout.mjs';
import { measureBoundary } from './MidiMultiLayout.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { prepareTimeSignatureChange } from './MidiTimeSignature.mjs';
import { createInteractiveSystems } from './MidiInteractiveSystems.mjs';

test('edited mixed meter uses the same measure boundaries in editor and published viewer',()=>{
  const doc=parseMidiDocument(createCelloStudyFixture()),history=createMidiHistory(doc),visibility=createMidiTrackVisibility();
  history.trackChange(prepareTimeSignatureChange(doc,0,3,4));history.trackChange(prepareTimeSignatureChange(doc,doc.division*3,6,8));
  const editor=createInteractiveSystems(doc,visibility,doc.tracks[0],700),viewer=createPublishedLayout(doc,visibility,700);
  const bounds=layout=>layout.systems.flatMap(system=>system.measures.map(measure=>[measure.start,measure.end]));
  assert.deepEqual(bounds(viewer),bounds(editor));assert.ok(bounds(viewer).some(([start])=>start===doc.division*3));
});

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
test('dense measures expand independently while all tracks share invertible timing', () => {
  const doc = parseMidiDocument(createCelloStudyFixture()), visibility = createMidiTrackVisibility();
  const baseline = createPublishedLayout(doc, visibility, 1200);
  const dense = doc.notes.filter(note => note.track === doc.tracks[0]);
  for (const [index, note] of dense.entries()) { note.on.tick = index * 10; note.off.tick = note.on.tick + 8; }
  const layout = createPublishedLayout(doc, visibility, 1200);
  const first = layout.systems[0], firstMeasure = first.measures[0];
  assert.ok(firstMeasure.width > baseline.systems[0].measures[0].width);
  for (const system of layout.systems) {
    assert.deepEqual(system.staves.map(staff => staff.clef), ['bass', 'treble']);
    for (const measure of system.measures) {
      const tick = (measure.start + measure.end) / 2;
      assert.ok(Math.abs(system.tickForX(system.xForTick(tick)) - tick) < 1e-8);
    }
  }
  assert.equal(layout.systems.at(-1).end, layout.timelineEnd);
});
test('track interval query retains sustains across system boundaries and follows edits', () => {
  const doc = parseMidiDocument(createCelloStudyFixture()), track = doc.tracks[0];
  const sustained = doc.notes.find(note => note.track === track && note.on.tick === 672);
  assert.ok(doc.noteIndex.queryTrack(track, 768, 800).includes(sustained));
  assert.ok(doc.noteIndex.queryTrack(track, 768, 800).every(note => note.track === track));
  sustained.off.tick = 700;
  assert.ok(!doc.noteIndex.queryTrack(track, 768, 800).includes(sustained));
});
test('key changes start a shared system, including an explicit mid-measure continuation', () => {
  const doc = parseMidiDocument(createCelloStudyFixture());
  doc.tracks[0].events.push({ tick: 0, data: [255, 89, 2, 1, 0] }, { tick: 500, data: [255, 89, 2, 255, 0] }, { tick: 768, data: [255, 89, 2, 0, 0] });
  const layout = createPublishedLayout(doc, createMidiTrackVisibility(), 2000);
  const changed = layout.systems.find(system => system.start === 500);
  assert.equal(layout.systems[0].key.name, 'G');
  assert.equal(changed.key.name, 'F'); assert.equal(changed.measures[0].number, 2);
  assert.equal(layout.systems.find(system => system.start === 768).key.name, 'C');
  assert.ok(layout.systems.every(system => system.staves.length === 2));
  assert.ok(Math.abs(changed.tickForX(changed.xForTick(600)) - 600) < 1e-8);
});
test('print systems retain separate authored rests on a clef-specific rest-only track', async () => {
  const {createEmptyMidiDocument,serializeMidiDocument}=await import('./MidiDocument.mjs');
  const {createMidiHistory}=await import('./MidiHistory.mjs');
  const {prepareRestChange}=await import('./MidiRests.mjs');
  const {silenceSegments}=await import('./MidiRhythm.mjs');
  const doc=createEmptyMidiDocument(), track=doc.tracks[0], history=createMidiHistory(doc), quarter=doc.division;
  history.setClef(track,'bass');
  history.trackChange(prepareRestChange(doc,[{track,tick:0,duration:'q'},{track,tick:quarter,duration:'qd'}]));
  const reopened=parseMidiDocument(serializeMidiDocument(doc)), restored=reopened.tracks[0], layout=createPublishedLayout(reopened,createMidiTrackVisibility(),400);
  assert.equal(layout.staves[0].clef,'bass');
  const written=layout.systems.flatMap(system=>silenceSegments(reopened,restored,system.start,system.end).filter(rest=>rest.rest));
  assert.deepEqual(written.map(rest=>[rest.tick,rest.duration]),[[0,'q'],[quarter,'qd']]);
});
