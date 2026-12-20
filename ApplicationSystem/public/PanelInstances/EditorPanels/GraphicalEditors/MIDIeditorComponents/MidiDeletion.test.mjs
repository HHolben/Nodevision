// Erasure and track-local time removal are separate atomic score operations.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseMidiDocument,serializeMidiDocument} from './MidiDocument.mjs';
import {createMidiHistory} from './MidiHistory.mjs';
import {planMidiErase} from './MidiErase.mjs';
import {prepareRippleDelete} from './MidiRippleDelete.mjs';
import {prepareRestChange,liveRests} from './MidiRests.mjs';
import {prepareSlurChange,slursForTrack} from './MidiSlurs.mjs';
import {lyricsForTrack} from './MidiLyrics.mjs';
import {melismaForLyric} from './MidiMelisma.mjs';
const chunk=a=>[77,84,114,107,0,0,0,a.length,...a];
const fixture=()=>parseMidiDocument(Uint8Array.from([77,84,104,100,0,0,0,6,0,1,0,2,0,96,...chunk([0,144,60,90,0,144,64,90,96,128,60,0,0,128,64,0,96,144,67,80,96,128,67,0,0,255,47,0]),...chunk([0,145,72,90,96,129,72,0,0,255,47,0])]).buffer);
test('erase preserves other chord tones and creates explicit rests only for uncovered time',()=>{
 const doc=fixture(),track=doc.tracks[0],history=createMidiHistory(doc),[a,b,c]=doc.notes.filter(note=>note.track===track),other=doc.chunks[1].raw.slice();
 assert.deepEqual(planMidiErase(doc,[a]),[]);history.edit([{note:a,delete:true}],null,null,null,planMidiErase(doc,[a]));
 assert.equal(liveRests(doc,track).length,0);history.undo();
 history.edit([{note:a,delete:true},{note:b,delete:true}],null,null,null,planMidiErase(doc,[a,b]));
 assert.deepEqual(liveRests(doc,track).map(r=>[r.tick,r.duration]),[[0,'q']]);assert.equal(c.on.tick,192);
 const saved=parseMidiDocument(serializeMidiDocument(doc));assert.equal(liveRests(saved,saved.tracks[0])[0].duration,'q');assert.deepEqual(saved.chunks[1].raw,other);
 history.undo();assert.equal(liveRests(doc,track).length,0);assert.equal(doc.noteOrder.count(track),3);
 history.redo();assert.equal(liveRests(doc,track).length,1);
});
test('ripple deletion removes a chord and closes time only within its track',()=>{
 const doc=fixture(),track=doc.tracks[0],history=createMidiHistory(doc),[a,b,c]=doc.notes.filter(note=>note.track===track),other=doc.chunks[1].raw.slice();
 history.trackChange(prepareSlurChange(doc,[a,c]));
 assert.throws(()=>prepareRippleDelete(doc,track,0,96,{notes:new Set([a]),rests:new Set()}),/every note/);
 history.trackChange(prepareRippleDelete(doc,track,0,96,{notes:new Set([a,b]),rests:new Set()}));
 assert.equal(doc.noteOrder.count(track),1);assert.equal(c.on.tick,96);assert.equal(slursForTrack(doc,track).length,0);
 assert.deepEqual(parseMidiDocument(serializeMidiDocument(doc)).chunks[1].raw,other);
 history.undo();assert.equal(c.on.tick,192);assert.equal(slursForTrack(doc,track).length,1);
 history.redo();assert.equal(c.on.tick,96);
});
test('ripple deletion removes an authored rest and rejects crossing or unknown events without mutation',()=>{
 const doc=fixture(),track=doc.tracks[0],history=createMidiHistory(doc);
 history.trackChange(prepareRestChange(doc,[{track,tick:96,duration:'q'}]));const rest=liveRests(doc,track)[0];
 assert.throws(()=>prepareRippleDelete(doc,track,48,96),/crosses/);
 const unknown={id:doc.nextId++,tick:192,order:track.nextOrder++,data:[255,1,1,65]};track.events.push(unknown);
 assert.throws(()=>prepareRippleDelete(doc,track,96,192,{notes:new Set(),rests:new Set([rest])}),/unsupported/);track.events.pop();
 history.trackChange(prepareRippleDelete(doc,track,96,192,{notes:new Set(),rests:new Set([rest])}));
 assert.equal(rest.deleted,true);assert.equal(doc.noteOrder.range(track,2,1)[0].on.tick,96);
 history.undo();assert.equal(rest.deleted,false);assert.equal(doc.noteOrder.range(track,2,1)[0].on.tick,192);
});
test('combined ripple deletion removes selected lyrics and shifts later melismas atomically',()=>{
 const doc=fixture(),track=doc.tracks[0],history=createMidiHistory(doc),[a,b]=doc.notes.filter(n=>n.track===track);
 history.setLyric(track,null,0,'one');history.setLyric(track,null,192,'two');const later=lyricsForTrack(track).find(l=>l.tick===192).event;history.setMelisma(track,later,288);
 history.trackChange(prepareRippleDelete(doc,track,0,96,{notes:new Set([a,b]),rests:new Set(),mode:'all'}));
 assert.deepEqual(lyricsForTrack(track).map(l=>[l.tick,l.text]),[[96,'two']]);assert.equal(melismaForLyric(track,later).end,192);
 history.undo();assert.deepEqual(lyricsForTrack(track).map(l=>l.tick),[0,192]);assert.equal(melismaForLyric(track,later).end,288);
 history.redo();assert.equal(later.tick,96);
});
