// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMelisma.test.mjs
// These tests exercise independent lyric extensions, MIDI persistence, history and continuation across publication systems using production modules.
import assert from 'node:assert/strict';
import { createCelloStudyFixture } from './MidiMultiFixture.mjs';
import { parseMidiDocument, serializeMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { lyricsForTrack } from './MidiLyrics.mjs';
import { melismaForLyric } from './MidiMelisma.mjs';
import { renderLyrics } from './MidiLyricRendering.mjs';
const doc=parseMidiDocument(createCelloStudyFixture()),track=doc.tracks[0],history=createMidiHistory(doc);
const notes=doc.notes.map(note=>[note.on.tick,note.off.tick,...note.on.data]);
history.setVerses(track,[{id:'1',name:'Verse 1',visible:true},{id:'two',name:'Verse 2',visible:true}]);
history.setLyric(track,null,0,'Snow',null,'1');history.setLyric(track,null,0,'Light',null,'two');
let [first,second]=lyricsForTrack(track);history.setMelisma(track,first.event,768);history.setMelisma(track,second.event,96);
assert.equal(melismaForLyric(track,first.event).end,768);assert.equal(melismaForLyric(track,second.event).end,96);
history.setMelisma(track,first.event,384);assert.equal(melismaForLyric(track,first.event).end,384);history.undo();assert.equal(melismaForLyric(track,first.event).end,768);history.redo();assert.equal(melismaForLyric(track,first.event).end,384);
history.setMelisma(track,first.event,768);history.setMelisma(track,second.event,null);assert.equal(melismaForLyric(track,second.event),null);history.undo();assert.equal(melismaForLyric(track,second.event).end,96);
const saved=serializeMidiDocument(doc),reopened=parseMidiDocument(saved),copy=reopened.tracks[0];[first,second]=lyricsForTrack(copy);
assert.equal(melismaForLyric(copy,first.event).end,768);assert.equal(melismaForLyric(copy,second.event).end,96);assert.deepEqual(reopened.notes.map(note=>[note.on.tick,note.off.tick,...note.on.data]),notes);
const lines=[],ctx={setFont(){},measureText:()=>({width:20}),fillText(){},beginPath(){},moveTo(x,y){this.start=[x,y];},lineTo(x,y){lines.push([this.start,[x,y]]);},stroke(){}};
const system=(start,end)=>({publication:true,start,end,renderLeft:115,renderRight:115+end-start,xForTick:tick=>115+tick-start});
renderLyrics(ctx,copy,system(0,384),130);renderLyrics(ctx,copy,system(384,768),130);
assert.ok(lines.some(line=>line[0][1]===133&&line[1][0]===499));assert.ok(lines.some(line=>line[0][0]===115&&line[0][1]===133));assert.ok(lines.some(line=>line[0][1]===153));
const original=lyricsForTrack(track).find(item=>item.verseId==='two');history.setVerses(track,[{id:'1',name:'Verse 1',visible:true}],'two');assert.equal(original.event.deleted,true);history.undo();assert.equal(melismaForLyric(track,original.event).end,96);
assert.throws(()=>history.setMelisma(track,original.event,0),/endpoint/);
