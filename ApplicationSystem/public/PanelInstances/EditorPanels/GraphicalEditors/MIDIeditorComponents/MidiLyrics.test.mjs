// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiLyrics.test.mjs
// These tests exercise standard lyric events, inline entry, history and safe timeline rendering using actual MIDI document modules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCelloStudyFixture } from './MidiMultiFixture.mjs';
import { createCarolFixture } from './MidiCarolFixture.mjs';
import { parseMidiDocument, serializeMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { lyricsForTrack, lyricText } from './MidiLyrics.mjs';
import { lyricPositions, renderLyrics, lyricPixelsPerTick } from './MidiLyricRendering.mjs';
import { lyricRowAtPoint } from './MidiLyricPointer.mjs';
import { createMidiLyricEditor } from './MidiLyricEditor.mjs';

test('standard lyric events round-trip unicode, long payloads, timing and unrelated music through history',()=>{
 const doc=parseMidiDocument(createCelloStudyFixture()),track=doc.tracks[0],history=createMidiHistory(doc);
 const before=doc.notes.map(n=>[n.track.index,n.on.tick,n.off.tick,...n.on.data]);
 const text='Καλά Noël '+ 'x'.repeat(140); history.setLyric(track,null,96,text);
 let lyric=lyricsForTrack(track)[0]; assert.equal(lyric.text,text); assert.ok(lyric.event.data[2]&128);
 history.setLyric(track,lyric.event,192,'<img onerror=alert(1)>'); assert.equal(lyricText(lyric.event),'<img onerror=alert(1)>');
 history.undo();assert.equal(lyricText(lyric.event),text);history.redo();assert.equal(lyric.event.tick,192);
 let reopened=parseMidiDocument(serializeMidiDocument(doc));assert.equal(lyricsForTrack(reopened.tracks[0])[0].text,'<img onerror=alert(1)>');
 assert.deepEqual(reopened.notes.map(n=>[n.track.index,n.on.tick,n.off.tick,...n.on.data]),before);
 history.setLyric(track,lyric.event,192,null);assert.equal(lyricsForTrack(track).length,0);history.undo();assert.equal(lyricsForTrack(track).length,1);
 reopened=parseMidiDocument(serializeMidiDocument(doc));assert.equal(lyricsForTrack(reopened.tracks[0])[0].tick,192);
});

test('non-UTF8 lyrics and ordinary text remain byte-preserved until explicitly edited',()=>{
 const doc=parseMidiDocument(createCelloStudyFixture()),track=doc.tracks[0], text={id:doc.nextId++,tick:20,order:track.nextOrder++,data:[255,1,2,0x80,0xff]},lyric={id:doc.nextId++,tick:24,order:track.nextOrder++,data:[255,5,2,0xe9,0xff]};
 track.events.push(text,lyric);track.modified=doc.modified=true;
 const bytes=lyric.data.slice();assert.equal(lyricText(lyric),'éÿ');assert.equal(lyricsForTrack(track).length,1);
 createMidiHistory(doc).setLyric(track,null,48,'new');const reread=parseMidiDocument(serializeMidiDocument(doc));
 assert.deepEqual(reread.tracks[0].events.find(e=>e.data[0]===255&&e.data[1]===1).data,text.data);
 assert.deepEqual(lyricsForTrack(reread.tracks[0])[0].event.data,bytes);
});

test('inline field commits syllables, skips onsets, edits and deletes via shared history',()=>{
 const old=globalThis.document, doc=parseMidiDocument(createCelloStudyFixture()),track=doc.tracks[0],history=createMidiHistory(doc),children=[];
 globalThis.document={createElement:()=>({style:{},dataset:{},listeners:{},setAttribute(){},addEventListener(k,fn){this.listeners[k]=fn;},focus(){},select(){},remove(){this.removed=true;},setRangeText(s){this.value+=s;}})};
 try {
  const layout={staves:[{track,top:0}],xForTick:t=>115+t}, state={midiDocument:doc,midiHistory:history,scoreTrack:track,trackVisibility:{isVisible:()=>true},multitrackLayout:layout,hiddenLyricTracks:new WeakSet(),rendererDiv:{append:e=>children.push(e)},insertionCursor:{tick:0},currentNotesData:doc.noteOrder.range(track,0,2).map(note=>({note})),statusDiv:{}};
  const noop=()=>{}, editor=createMidiLyricEditor(state,{isActive:()=>true,getSelectedIndices:()=>[],selectionSnapshot:()=>({ids:[]}),syncMidiDirty:noop,syncMIDIToolbarState:noop,renderSheetMusic:noop,reportMidiEditError:e=>{throw e;}});
  const key=(input,k,opts={})=>input.listeners.keydown({key:k,preventDefault(){},...opts});
  editor.open();let field=children.at(-1);field.value='Snow';key(field,' ');assert.equal(lyricsForTrack(track)[0].text,'Snow');
  field=children.at(-1);assert.equal(field.value,'');field.value='fall';key(field,'-');assert.deepEqual(lyricsForTrack(track).map(x=>[x.tick,x.text]),[[0,'Snow'],[96,'fall-']]);
  field=children.at(-1);key(field,'Tab');field=children.at(-1);field.value='soft';key(field,'Enter');assert.equal(lyricsForTrack(track).at(-1).tick,336);
  history.undo();assert.equal(lyricsForTrack(track).length,2);
  state.insertionCursor.tick=96;editor.open();field=children.at(-1);assert.equal(field.value,'fall-');field.value='';key(field,'Enter');assert.equal(lyricsForTrack(track).length,1);history.undo();assert.equal(lyricsForTrack(track).length,2);
 } finally {globalThis.document=old;}
});

test('lyric positioning shares tick axis and passes markup as text',()=>{
 const doc=parseMidiDocument(createCarolFixture()),track=doc.tracks[0],history=createMidiHistory(doc);history.setLyric(track,null,480,'<script>alert(1)</script>');
 const layout={renderLeft:0,renderRight:800,pixelsPerTick:1,tickForX:x=>x,xForTick:x=>x+115}, calls=[];
 const positions=lyricPositions(track,layout);assert.equal(positions.find(x=>x.tick===480).x,595);
 renderLyrics({setFont(){},measureText:s=>({width:s.length}),fillText:(...args)=>calls.push(args)},track,layout);
 assert.ok(calls.some(([text])=>text==='<script>alert(1)</script>'));assert.ok(!calls.some(([text])=>typeof text!=='string'));
});

test('format zero retains simultaneous empty lyric and regular text across unrelated edits',()=>{
 const track=[0,255,1,1,65,0,255,5,0,0,144,60,80,96,128,60,0,0,255,47,0];
 const bytes=Uint8Array.from([77,84,104,100,0,0,0,6,0,0,0,1,0,96,77,84,114,107,0,0,0,track.length,...track]);
 const doc=parseMidiDocument(bytes.buffer), lyrics=lyricsForTrack(doc.tracks[0]);assert.equal(lyrics.length,1);assert.equal(lyrics[0].text,'');assert.equal(lyrics[0].tick,0);
 const history=createMidiHistory(doc), note=doc.notes[0];history.edit([{note,pitch:61}]);const reopened=parseMidiDocument(serializeMidiDocument(doc));
 assert.equal(reopened.format,0);assert.equal(lyricsForTrack(reopened.tracks[0])[0].text,'');assert.ok(reopened.tracks[0].events.some(e=>e.data[0]===255&&e.data[1]===1));
});

test('shared spacing accounts for visible lyric text without changing tick positions',()=>{
 const doc=parseMidiDocument(createCelloStudyFixture()),track=doc.tracks[0],history=createMidiHistory(doc);
 history.setLyric(track,null,0,'a-very-long-lyric');history.setLyric(track,null,24,'next');
 const ticks=lyricsForTrack(track).map(item=>item.tick), pixels=lyricPixelsPerTick([track],doc.division);
 assert.ok(pixels>1);assert.equal(lyricPixelsPerTick([track],doc.division,new WeakSet([track])),1);
 assert.deepEqual(lyricsForTrack(track).map(item=>item.tick),ticks);
});

test('lyric row hit testing follows track, note onset and score zoom',()=>{
 const doc=parseMidiDocument(createCelloStudyFixture()),track=doc.tracks[0];
 const staff={track,top:0,height:180,lyricY:150},axis={staves:[staff],start:0,end:384,top:0,tickForX:x=>x-115};
 const state={midiDocument:doc,multitrackLayout:axis,rendererDiv:{getBoundingClientRect:()=>({left:10,top:20})},hiddenLyricTracks:new WeakSet()};
 assert.deepEqual(lyricRowAtPoint(state,10+115+94,20+150),{track,tick:96,verse:'1',caret:0});
 assert.equal(lyricRowAtPoint(state,10+115,20+100),null);
 state.wrappedLayout={zoom:2,systems:[axis],systemForY:()=>0};
 assert.deepEqual(lyricRowAtPoint(state,10+2*(115+94),20+2*150),{track,tick:96,verse:'1',caret:0});
 state.hiddenLyricTracks.add(track);assert.equal(lyricRowAtPoint(state,10+230,20+300),null);
});
