// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiCombinedEdit.test.mjs
// This file exercises explicit combined edits, exact onset association, chord preservation, melisma timing, history and MIDI serialization.
import assert from 'node:assert/strict';
import { createCelloStudyFixture } from './MidiMultiFixture.mjs';
import { parseMidiDocument, serializeMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { lyricsForTrack } from './MidiLyrics.mjs';
import { melismaForLyric } from './MidiMelisma.mjs';
const doc = parseMidiDocument(createCelloStudyFixture()), track = doc.tracks[0], history = createMidiHistory(doc);
history.setVerses(track,[{id:'1',name:'One',visible:true},{id:'two',name:'Two',visible:true}]);
history.setLyric(track,null,0,'First',null,'1'); history.setLyric(track,null,0,'Second',null,'two');
const [first,second] = lyricsForTrack(track); history.setMelisma(track,second.event,96);
const notes = doc.notes.filter(note => note.track === track && note.on.tick === 0);
const before = notes.map(note => note.on.tick), options = {mode:'all'};
history.edit(notes.map(note => ({note,tick:note.on.tick+24})),null,null,options);
assert.deepEqual(lyricsForTrack(track).map(item => item.tick),[24,24]);
assert.equal(melismaForLyric(track,second.event).end,120);
history.undo(); assert.deepEqual(notes.map(note => note.on.tick),before); assert.equal(melismaForLyric(track,second.event).end,96);
history.redo(); assert.equal(first.event.tick,24);
let reopened = parseMidiDocument(serializeMidiDocument(doc));
assert.deepEqual(lyricsForTrack(reopened.tracks[0]).map(item => [item.text,item.verseId,item.tick]),[['First','1',24],['Second','two',24]]);
assert.equal(melismaForLyric(reopened.tracks[0],lyricsForTrack(reopened.tracks[0])[1].event).end,120);
history.edit(notes.map(note => ({note,delete:true})),null,null,{mode:'active',activeVerse:()=> 'two'});
assert.equal(first.event.deleted,false); assert.equal(second.event.deleted,true); history.undo(); assert.equal(second.event.deleted,false);
history.edit(notes.map(note => ({note,tick:note.on.tick+24}))); assert.equal(first.event.tick,24);
