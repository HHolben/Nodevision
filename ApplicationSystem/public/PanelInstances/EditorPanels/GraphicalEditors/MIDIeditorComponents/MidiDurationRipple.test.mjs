import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMidiDocument, serializeMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { prepareRestChange, liveRests } from './MidiRests.mjs';
import { prepareDurationRipple } from './MidiDurationRipple.mjs';
import { lyricsForTrack } from './MidiLyrics.mjs';
import { melismaForLyric } from './MidiMelisma.mjs';

const chunk=events=>[77,84,114,107,0,0,0,events.length,...events];
const fixture=()=>parseMidiDocument(Uint8Array.from([77,84,104,100,0,0,0,6,0,1,0,2,0,96,
 ...chunk([0,144,48,90,96,128,48,0,96,144,55,80,96,128,55,0,0,255,47,0]),
 ...chunk([0,145,72,90,96,129,72,0,0,255,47,0])]).buffer);

test('duration changes shift subsequent rests, notes and lyric endpoints atomically',()=>{
 const doc=fixture(),track=doc.tracks[0],history=createMidiHistory(doc),other=doc.chunks[1].raw.slice();
 history.trackChange(prepareRestChange(doc,[{track,tick:96,duration:'q'}]));
 history.setLyric(track,null,192,'snow');const lyric=lyricsForTrack(track)[0].event;history.setMelisma(track,lyric,288);
 const tempo={id:doc.nextId++,tick:192,order:track.nextOrder++,data:[255,81,3,7,161,32]};track.events.push(tempo);
 const note=doc.notes[0];history.trackChange(prepareDurationRipple(doc,track,[note],192));
 assert.deepEqual(doc.notes.filter(n=>n.track===track).map(n=>[n.on.tick,n.off.tick]),[[0,192],[288,384]]);
 assert.equal(liveRests(doc,track)[0].tick,192);assert.equal(lyric.tick,288);assert.equal(melismaForLyric(track,lyric).end,384);assert.equal(tempo.tick,192);
 assert.deepEqual(parseMidiDocument(serializeMidiDocument(doc)).chunks[1].raw,other);
 history.undo();assert.equal(note.off.tick,96);assert.equal(liveRests(doc,track)[0].tick,96);assert.equal(lyric.tick,192);
 history.redo();assert.equal(note.off.tick,192);assert.equal(lyric.tick,288);
 history.trackChange(prepareDurationRipple(doc,track,[note],48));assert.deepEqual(doc.notes.filter(n=>n.track===track).map(n=>[n.on.tick,n.off.tick]),[[0,48],[144,240]]);assert.equal(liveRests(doc,track)[0].tick,48);
});

test('ambiguous crossing notes and unknown later events are rejected without mutation',()=>{
 const doc=fixture(),track=doc.tracks[0],note=doc.notes[0],before=Array.from(new Uint8Array(serializeMidiDocument(doc)));
 const other=doc.notes[1];other.on.tick=48;other.off.tick=192;
 assert.throws(()=>prepareDurationRipple(doc,track,[note],192),/crosses/);
 other.on.tick=192;other.off.tick=288;
 const unknown={id:doc.nextId++,tick:192,order:track.nextOrder++,data:[255,127,3,1,2,3]};track.events.push(unknown);
 assert.throws(()=>prepareDurationRipple(doc,track,[note],192),/unsupported/);track.events.pop();
 assert.deepEqual(Array.from(new Uint8Array(serializeMidiDocument(doc))),before);
});

test('selected separate rest intervals are removed without deleting notes between them',async()=>{
 const {prepareRippleDelete}=await import('./MidiRippleDelete.mjs');
 const {prepareSequentialInsert}=await import('./MidiSequentialInsert.mjs');
 const doc=fixture(),track=doc.tracks[0],history=createMidiHistory(doc);
 history.trackChange(prepareRestChange(doc,[{track,tick:96,duration:'q'},{track,tick:288,duration:'q'}]));
 history.trackChange(prepareSequentialInsert(doc,track,{tick:384,duration:96,pitch:60}));
 const rests=liveRests(doc,track);
 history.trackChange(prepareRippleDelete(doc,track,96,384,{notes:new Set(),rests:new Set(rests),intervals:[[96,192],[288,384]]}));
 assert.deepEqual(doc.notes.filter(n=>n.track===track&&!n.on.deleted).map(n=>[n.on.tick,n.off.tick]),[[0,96],[96,192],[192,288]]);
 assert.equal(liveRests(doc,track).length,0);history.undo();assert.deepEqual(liveRests(doc,track).map(r=>r.tick),[96,288]);
 history.redo();assert.deepEqual(doc.notes.filter(n=>n.track===track&&!n.on.deleted).map(n=>n.on.tick),[0,96,192]);
});

test('an inferred rest is removed by closing its silent interval',async()=>{
 const {prepareRippleDelete}=await import('./MidiRippleDelete.mjs');
 const doc=fixture(),track=doc.tracks[0],history=createMidiHistory(doc);
 history.trackChange(prepareRippleDelete(doc,track,96,192,{notes:new Set(),rests:new Set(),intervals:[[96,192]]}));
 assert.deepEqual(doc.notes.filter(n=>n.track===track).map(n=>n.on.tick),[0,96]);history.undo();assert.equal(doc.notes[1].on.tick,192);
});
