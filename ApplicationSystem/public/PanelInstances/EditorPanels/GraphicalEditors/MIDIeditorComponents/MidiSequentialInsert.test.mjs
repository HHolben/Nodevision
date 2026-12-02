// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiSequentialInsert.test.mjs
// These tests exercise track-local sequential insertion through the canonical history with chords, lyrics, rests, conductor events, serialization, and rejection of ambiguous transformations. The untouched second track demonstrates timing isolation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMidiDocument, serializeMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { prepareRestChange, liveRests } from './MidiRests.mjs';
import { prepareSequentialInsert } from './MidiSequentialInsert.mjs';
import { lyricsForTrack } from './MidiLyrics.mjs';
import { melismaForLyric } from './MidiMelisma.mjs';
import { caretTickForX } from './MidiCaretHitTest.mjs';

const chunk=events=>[77,84,114,107,0,0,0,events.length,...events];
const fixture=()=>parseMidiDocument(Uint8Array.from([77,84,104,100,0,0,0,6,0,1,0,2,0,96,
 ...chunk([0,144,48,90,0,144,52,90,96,128,48,0,0,128,52,0,96,144,55,80,96,128,55,0,0,255,47,0]),
 ...chunk([0,145,72,90,96,129,72,0,0,255,47,0])]).buffer);

test('inserting time preserves a preceding chord, shifts rests and lyrics, and leaves conductor and other track intact',()=>{
 const doc=fixture(), track=doc.tracks[0], history=createMidiHistory(doc), other=doc.chunks[1].raw.slice();
 history.trackChange(prepareRestChange(doc,[{track,tick:96,duration:'q'}]));
 history.setLyric(track,null,192,'snow'); const lyric=lyricsForTrack(track)[0].event;
 history.setMelisma(track,lyric,288);
 const tempo={id:doc.nextId++,tick:192,order:track.nextOrder++,data:[255,81,3,7,161,32]}; track.events.push(tempo);
 const change=prepareSequentialInsert(doc,track,{tick:96,duration:48,channel:0,pitch:60});
 history.trackChange(change);
 assert.deepEqual(doc.notes.filter(note=>note.track===track && !note.on.deleted).map(note=>[note.on.tick,note.off.tick]),[[0,96],[0,96],[240,336],[96,144]]);
 assert.deepEqual(liveRests(doc,track).map(rest=>rest.tick),[144]);
 assert.equal(lyric.tick,240); assert.equal(melismaForLyric(track,lyric).end,336); assert.equal(tempo.tick,192); assert.equal(track.endEvent.tick,336);
 let reopened=parseMidiDocument(serializeMidiDocument(doc));
 assert.deepEqual(reopened.chunks[1].raw,other); assert.equal(lyricsForTrack(reopened.tracks[0])[0].event.tick,240);
 assert.equal(melismaForLyric(reopened.tracks[0],lyricsForTrack(reopened.tracks[0])[0].event).end,336);
 history.undo(); assert.equal(lyric.tick,192); assert.equal(melismaForLyric(track,lyric).end,288); assert.equal(liveRests(doc,track)[0].tick,96);
 history.redo(); reopened=parseMidiDocument(serializeMidiDocument(doc)); assert.equal(reopened.tracks[0].endEvent.tick,336);
});
test('crossing voices and unknown timed metadata are rejected without mutation',()=>{
 const doc=fixture(), track=doc.tracks[0], before=Array.from(new Uint8Array(serializeMidiDocument(doc)));
 assert.throws(()=>prepareSequentialInsert(doc,track,{tick:48,duration:48,pitch:60}),/boundary/);
 const unknown={id:doc.nextId++,tick:192,order:track.nextOrder++,data:[255,127,3,1,2,3]}; track.events.push(unknown);
 assert.throws(()=>prepareSequentialInsert(doc,track,{tick:96,duration:48,pitch:60}),/unsupported/);
 track.events.pop(); assert.deepEqual(Array.from(new Uint8Array(serializeMidiDocument(doc))),before);
});
test('history refuses to discard externally modified inserted events',()=>{
 const doc=fixture(),track=doc.tracks[0],history=createMidiHistory(doc);
 const change=prepareSequentialInsert(doc,track,{tick:96,duration:48,pitch:60}); history.trackChange(change);
 change.note.on.data[1]=61;
 assert.throws(()=>history.undo(),/no longer matches/);
 assert.equal(change.note.on.deleted,false); assert.equal(track.endEvent.tick,336);
});
test('caret clicks between adjacent onset groups resolve to their shared boundary',()=>{
 const doc=fixture(),track=doc.tracks[0],history=createMidiHistory(doc);
 history.trackChange(prepareRestChange(doc,[{track,tick:96,duration:'q'}]));
 const layout={xForTick:tick=>100+tick,tickForX:x=>x-100};
 assert.equal(caretTickForX(doc,track,layout,148,24),96);
 assert.equal(caretTickForX(doc,track,layout,244,24),192);
});
