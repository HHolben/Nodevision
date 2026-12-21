// Interval clipboard retains silence and track offsets, with one undoable paste transaction.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseMidiDocument,serializeMidiDocument} from './MidiDocument.mjs';
import {createMidiHistory} from './MidiHistory.mjs';
import {prepareRestChange,liveRests} from './MidiRests.mjs';
import {copyMidiRange,prepareMidiRangePaste} from './MidiRangeClipboard.mjs';
import {prepareMidiRangeCut} from './MidiRangeCut.mjs';
import {moveMidiRange} from './MidiRangeMove.mjs';
import {lyricsForTrack} from './MidiLyrics.mjs';
import {melismaForLyric} from './MidiMelisma.mjs';
import {prepareSlurChange,slursForTrack} from './MidiSlurs.mjs';
import {createMidiClipboard} from './MidiClipboard.mjs';
import {createMultiLayout} from './MidiMultiLayout.mjs';
import {createInteractiveSystems} from './MidiInteractiveSystems.mjs';
import {prepareTimeSignatureChange} from './MidiTimeSignature.mjs';
const chunk=a=>[77,84,114,107,0,0,0,a.length,...a];
const fixture=()=>parseMidiDocument(Uint8Array.from([77,84,104,100,0,0,0,6,0,1,0,2,0,96,...chunk([0,144,60,90,96,128,60,0,96,144,67,80,96,128,67,0,0,255,47,0]),...chunk([0,145,72,90,96,129,72,0,0,255,47,0])]).buffer);
test('copy and paste preserves track offsets, authored rests, silence and history',()=>{
 const doc=fixture(),history=createMidiHistory(doc),[first,second]=doc.tracks;
 history.trackChange(prepareRestChange(doc,[{track:first,tick:96,duration:'q'}]));
 const text=copyMidiRange(doc,{start:0,end:192,tracks:[first,second]});
 history.trackChange(prepareMidiRangePaste(doc,first,288,text));
 assert.deepEqual(doc.notes.filter(n=>!n.on.deleted&&n.on.tick>=288).map(n=>[n.track.index,n.on.tick,n.on.data[1]]),[[0,288,60],[1,288,72]]);
 assert.equal(liveRests(doc,first).find(r=>r.tick===384).duration,'q');assert.equal(second.endEvent.tick,480);
 const saved=parseMidiDocument(serializeMidiDocument(doc));assert.equal(saved.notes.filter(n=>n.on.tick===288).length,2);
 history.undo();assert.equal(doc.noteOrder.count(second),1);assert.equal(second.endEvent.tick,96);
 history.redo();assert.equal(doc.noteOrder.count(second),2);assert.equal(second.endEvent.tick,480);
});
test('cut retains silence and restores notes and lyrics as one history operation',()=>{
 const doc=fixture(),history=createMidiHistory(doc),track=doc.tracks[0],note=doc.notes[0];
 history.setLyric(track,null,0,'hello');
 const range={start:0,end:96,tracks:[track]};history.trackChange(prepareMidiRangeCut(doc,range,'all'));
 assert.equal(note.on.deleted,true);assert.equal(liveRests(doc,track)[0].duration,'q');
 assert.equal(track.events.some(event=>!event.deleted&&event.data[0]===255&&event.data[1]===5),false);
 history.undo();assert.equal(note.on.deleted,false);assert.equal(liveRests(doc,track).length,0);
 assert.equal(track.events.some(event=>!event.deleted&&event.data[0]===255&&event.data[1]===5),true);
 history.redo();assert.equal(note.on.deleted,true);
});
test('paste rejects collisions and malformed data before changing the score',()=>{
 const doc=fixture(),first=doc.tracks[0],text=copyMidiRange(doc,{start:0,end:96,tracks:[first]}),before=new Uint8Array(serializeMidiDocument(doc));
 assert.throws(()=>prepareMidiRangePaste(doc,first,192,text),/contains musical events/);
 assert.throws(()=>prepareMidiRangePaste(doc,first,300,'Nodevision MIDI range v1\n{}'),/Invalid/);
 assert.deepEqual(new Uint8Array(serializeMidiDocument(doc)),before);
});
test('moving a range is atomic and rejects occupied destinations',()=>{
 const doc=fixture(),track=doc.tracks[0],history=createMidiHistory(doc),range={start:0,end:96,tracks:[track]};
 const state={midiDocument:doc,midiHistory:history,midiRange:range,trackVisibility:{isVisible:()=>true},playbackState:{status:'stopped'},statusDiv:{}};
 const actions={selectionSnapshot:()=>({ids:[],cursor:{tick:0}}),rebuildAfterDrag(){},syncMidiDirty(){},syncMIDIToolbarState(){},reportMidiEditError:error=>{throw error;}};
 const original=new Uint8Array(serializeMidiDocument(doc));
 assert.throws(()=>moveMidiRange(state,actions,{start:192,end:288,tracks:[track]}),/contains musical events/);
 assert.equal(doc.noteOrder.range(track,0,1)[0].on.tick,0);assert.deepEqual(new Uint8Array(serializeMidiDocument(doc)),original);
 assert.equal(moveMidiRange(state,actions,{start:288,end:384,tracks:[track]}),true);
 assert.deepEqual(doc.noteOrder.range(track,0,2).map(n=>n.on.tick),[192,288]);
 history.undo();assert.deepEqual(doc.noteOrder.range(track,0,2).map(n=>n.on.tick),[0,192]);
 history.redo();assert.deepEqual(doc.noteOrder.range(track,0,2).map(n=>n.on.tick),[192,288]);
});
test('range paste preserves lyric extension and slur associations',()=>{
 const doc=fixture(),track=doc.tracks[0],history=createMidiHistory(doc),notes=doc.notes.filter(n=>n.track===track);
 history.setLyric(track,null,0,'hello');const lyric=lyricsForTrack(track)[0].event;history.setMelisma(track,lyric,192);history.trackChange(prepareSlurChange(doc,notes));
 const text=copyMidiRange(doc,{start:0,end:288,tracks:[track]},'all');history.trackChange(prepareMidiRangePaste(doc,track,288,text));
 const saved=parseMidiDocument(serializeMidiDocument(doc)),savedTrack=saved.tracks[0],copied=lyricsForTrack(savedTrack).find(item=>item.tick===288);
 assert.equal(copied.text,'hello');assert.equal(melismaForLyric(savedTrack,copied.event).end,480);assert.equal(slursForTrack(saved,savedTrack).length,2);
 history.undo();assert.equal(lyricsForTrack(track).length,1);assert.equal(slursForTrack(doc,track).length,1);
 history.redo();assert.equal(lyricsForTrack(track).length,2);assert.equal(slursForTrack(doc,track).length,2);
});

test('clipboard pastes at the selected staff and tick, or at an explicitly navigated caret',()=>{
 const oldDocument=globalThis.document;globalThis.document={querySelector:()=>null};
 try {
  for(const atCaret of [false,true]) {
   const doc=fixture(),[first,second]=doc.tracks,history=createMidiHistory(doc),text=copyMidiRange(doc,{start:0,end:96,tracks:[first]});
   const root={isConnected:true,contains:()=>true},context={midiRoot:root,midiDocument:doc,midiHistory:history,scoreTrack:first,insertionCursor:{tick:288},midiMouseTool:'midi-range',midiRange:{start:384,end:480,tracks:[second]},midiRangePasteAtCursor:atCaret,trackVisibility:{isVisible:()=>true},playbackState:{status:'stopped'},statusDiv:{}};
   const noop=()=>{},actions={isActive:()=>true,selectionSnapshot:()=>({ids:[],cursor:{tick:288}}),rebuildScoreView:noop,renderSheetMusic:noop,restoreSelection:noop,syncMidiDirty:noop,syncMIDIToolbarState:noop,reportMidiEditError:error=>{throw error;}};
   let prevented=false;createMidiClipboard(context,actions).paste({target:{closest:()=>null},clipboardData:{getData:()=>text},preventDefault:()=>{prevented=true;}});
   const expectedTrack=atCaret?first:second,expectedTick=atCaret?288:384;
   assert.ok(prevented);assert.ok(doc.notes.some(n=>n.track===expectedTrack&&n.on.tick===expectedTick&&n.on.data[1]===60));
   history.undo();assert.ok(!doc.notes.some(n=>n.track===expectedTrack&&n.on.tick===expectedTick&&!n.on.deleted));
  }
 } finally {globalThis.document=oldDocument;}
});

test('range layout exposes a trailing measure without modifying the document',()=>{
 const doc=fixture(),visibility={isVisible:()=>true},track=doc.tracks[0],before=new Uint8Array(serializeMidiDocument(doc));
 const ordinary=createMultiLayout(doc,visibility,track,800),extra=createMultiLayout(doc,visibility,track,800,null,true);
 assert.equal(ordinary.timelineEnd,384);assert.equal(extra.timelineEnd,768);
 const systems=createInteractiveSystems(doc,visibility,track,800,null,1,true);assert.equal(systems.timelineEnd,768);assert.equal(systems.systems.at(-1).end,768);
 assert.deepEqual(new Uint8Array(serializeMidiDocument(doc)),before);
 const meterDoc=fixture();createMidiHistory(meterDoc).trackChange(prepareTimeSignatureChange(meterDoc,0,3,4));
 assert.equal(createMultiLayout(meterDoc,visibility,meterDoc.tracks[0],800,null,true).timelineEnd,864);
});
test('custom tick rests scale with the destination MIDI resolution',()=>{
 const source=fixture(),track=source.tracks[0],history=createMidiHistory(source);history.trackChange(prepareRestChange(source,[{track,tick:96,duration:'t1',channel:0}]));
 const text=copyMidiRange(source,{start:96,end:192,tracks:[track]});
 const destination=fixture(),target=destination.tracks[0];destination.division=192;createMidiHistory(destination).trackChange(prepareMidiRangePaste(destination,target,768,text));
 assert.equal(liveRests(destination,target).find(rest=>rest.tick===768).ticks,2);
});
