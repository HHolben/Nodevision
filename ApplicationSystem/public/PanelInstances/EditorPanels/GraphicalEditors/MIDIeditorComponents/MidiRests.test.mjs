// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiRests.test.mjs
// These tests exercise authored rest metadata, notation reconciliation, editor selection, and canonical history against real MIDI documents. They verify that rests do not alter sounding events or unrelated metadata.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyMidiDocument, parseMidiDocument, serializeMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { prepareRestChange, liveRests } from './MidiRests.mjs';
import { silenceSegments } from './MidiRhythm.mjs';
import { createMidiEditorSelection } from './MidiEditorSelection.mjs';
import { createMidiPlaybackTimeline } from './MidiPlaybackTimeline.mjs';
import { RHYTHMS } from './MidiRhythmValues.mjs';
import { createThreeTrackFixture } from './MidiMultiFixture.mjs';

test('all supported rest values retain independent timing on independent tracks', () => {
  const doc=parseMidiDocument(createThreeTrackFixture()), history=createMidiHistory(doc);
  const first=doc.tracks[0], second=doc.tracks[2]; let tick=first.endEvent.tick;
  for (const [duration,beats] of RHYTHMS) {
    history.trackChange(prepareRestChange(doc,[{track:first,tick,duration,channel:0}])); tick+=beats*doc.division;
  }
  const secondStart=second.endEvent.tick;
  history.trackChange(prepareRestChange(doc,[{track:second,tick:secondStart,duration:'hd',channel:2}]));
  const reopened=parseMidiDocument(serializeMidiDocument(doc));
  assert.deepEqual(liveRests(reopened,reopened.tracks[0]).map(rest=>rest.duration),RHYTHMS.map(([duration])=>duration));
  assert.deepEqual(liveRests(reopened,reopened.tracks[2]).map(rest=>[rest.tick,rest.duration,rest.channel]),[[secondStart,'hd',2]]);
  assert.equal(liveRests(reopened,reopened.tracks[1]).length,0);
});

test('consecutive and dotted rests retain their boundaries and trailing end through history and serialization', () => {
  const doc=createEmptyMidiDocument(), track=doc.tracks[0], history=createMidiHistory(doc), division=doc.division;
  for (const [tick,duration] of [[0,'q'],[division,'8'],[division*1.5,'8d']]) history.trackChange(prepareRestChange(doc,[{track,tick,duration,channel:3}]));
  const segments=silenceSegments(doc,track,0,division*4), authored=segments.filter(item=>item.rest);
  assert.deepEqual(authored.map(item=>[item.tick,item.duration]),[[0,'q'],[division,'8'],[division*1.5,'8d']]);
  assert.equal(segments.filter(item=>!item.rest && item.tick < division*2.25).length,0);
  const reopened=parseMidiDocument(serializeMidiDocument(doc));
  assert.deepEqual(liveRests(reopened,reopened.tracks[0]).map(rest=>[rest.tick,rest.duration,rest.channel]),[[0,'q',3],[division,'8',3],[division*1.5,'8d',3]]);
  assert.equal(reopened.tracks[0].endEvent.tick,division*2.25);
  assert.equal(reopened.notes.length,0);
  history.undo(); assert.equal(liveRests(doc,track).length,2); assert.equal(track.endEvent.tick,division*1.5);
  history.redo(); assert.equal(liveRests(doc,track).length,3); assert.equal(track.endEvent.tick,division*2.25);
});

test('selected notes and rests edit and delete as one history entry without changing playback pitch', () => {
  const doc=createEmptyMidiDocument(), track=doc.tracks[0], history=createMidiHistory(doc), division=doc.division;
  const creation=prepareRestChange(doc,[{track,tick:0,duration:'q'}]); history.trackChange(creation);
  const rest=creation.rests[0], note=history.insert(null,60,division,null,{track,tick:division,channel:0});
  const before=createMidiPlaybackTimeline(doc).events.filter(item => (item.event.data[0]&0xf0)===0x90).map(item=>item.event.data.slice());
  const notes=()=>doc.noteOrder.range(track,0,doc.noteOrder.count(track)).map(item=>({note:item}));
  const selection=createMidiEditorSelection({getDocument:()=>doc,getTrack:()=>track,getNotes:notes,getCursor:()=>null,setCursor(){}});
  selection.selectRest(rest); assert.equal(selection.state.type,'rest');
  selection.addIndexToSelection(0); assert.equal(selection.state.ids.size,2);
  history.edit([{note,duration:division/2}],null,null,null,[{rest,duration:'8'}]);
  assert.deepEqual([rest.duration,note.off.tick-note.on.tick],['8',division/2]);
  history.undo(); assert.deepEqual([rest.duration,note.off.tick-note.on.tick],['q',division]);
  history.redo(); assert.deepEqual([rest.duration,note.off.tick-note.on.tick],['8',division/2]);
  history.edit([{note,delete:true}],null,null,null,[{rest,delete:true}]);
  assert.equal(liveRests(doc).length,0); assert.ok(note.on.deleted);
  history.undo(); assert.equal(rest.deleted,false); assert.equal(note.on.deleted,false);
  assert.deepEqual(createMidiPlaybackTimeline(doc).events.filter(item => (item.event.data[0]&0xf0)===0x90).map(item=>item.event.data.slice()),before);
});

test('rest overlap is rejected atomically and legacy files retain unrelated metadata', () => {
  const doc=createEmptyMidiDocument(), track=doc.tracks[0], history=createMidiHistory(doc), division=doc.division;
  const unrelated={id:doc.nextId++,tick:0,order:track.nextOrder++,data:[255,127,3,1,2,3]}; track.events.push(unrelated); track.modified=doc.modified=true;
  const creation=prepareRestChange(doc,[{track,tick:0,duration:'q'}]); history.trackChange(creation);
  const rest=creation.rests[0], note=history.insert(null,62,division,null,{track,tick:division,channel:0});
  assert.throws(()=>history.edit([{note,duration:division/2}],null,null,null,[{rest,duration:'h'}]),/sounding/);
  assert.equal(rest.duration,'q'); assert.equal(note.off.tick-note.on.tick,division);
  const reopened=parseMidiDocument(serializeMidiDocument(doc));
  assert.ok(reopened.tracks[0].events.some(event=>String(event.data)===String(unrelated.data)));
  assert.equal(liveRests(parseMidiDocument(createEmptyMidiDocument().original.buffer)).length,0);
});
test('a mixed transaction validates rests against the proposed shortened note',()=>{
  const doc=createEmptyMidiDocument(), track=doc.tracks[0], history=createMidiHistory(doc), quarter=doc.division;
  const note=history.insert(null,60,quarter*2,null,{track,tick:0,channel:0});
  const creation=prepareRestChange(doc,[{track,tick:quarter*2,duration:'8'}]); history.trackChange(creation);
  const rest=creation.rests[0]; history.edit([{note,duration:quarter}],null,null,null,[{rest,duration:'q'}]);
  assert.equal(note.off.tick,quarter); assert.equal(rest.duration,'q');
  history.undo(); assert.equal(note.off.tick,quarter*2); assert.equal(rest.duration,'8');
  history.redo(); assert.equal(rest.duration,'q');
});
