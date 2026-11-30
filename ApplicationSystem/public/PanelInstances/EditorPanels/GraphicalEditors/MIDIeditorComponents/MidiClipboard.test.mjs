// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiClipboard.test.mjs
// These tests exercise native clipboard event routing and atomic passage history on real MIDI documents.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMidiClipboard } from './MidiClipboard.mjs';
import { createThreeTrackFixture } from './MidiMultiFixture.mjs';
import { parseMidiDocument, serializeMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';

test('clipboard copies, pastes to active track and replays one history transaction', () => {
 const doc = parseMidiDocument(createThreeTrackFixture()), source = doc.tracks[0], dest = doc.tracks[1], history = createMidiHistory(doc);
 const root = { isConnected:true, contains:()=>true }, state = { midiDocument:doc, midiHistory:history, midiRoot:root, scoreTrack:source, trackVisibility:{isVisible:()=>true}, currentNotesData:doc.noteOrder.range(source,0,2).map(note=>({note})), insertionCursor:{tick:0,channel:1}, statusDiv:{} };
 let selected, error; const noop = ()=>{}, actions = { isActive:()=>true, getSelectedIndices:()=>[0,1], selectionSnapshot:()=>({ids:[]}), deleteSelectedNotes:noop, rebuildScoreView:noop, renderSheetMusic:noop, restoreSelection:s=>{selected=s;}, syncMidiDirty:noop, syncMIDIToolbarState:noop, reportMidiEditError:e=>{error=e;} };
 const previous = globalThis.document; globalThis.document = {querySelector:()=>null};
 try {
  let text='', prevented=false; const data={setData:(_,s)=>{text=s;},getData:()=>text}, event={target:root,clipboardData:data,preventDefault:()=>{prevented=true;}};
  const clipboard=createMidiClipboard(state,actions), before=doc.noteOrder.count(dest), sourceBytes=doc.chunks[0].raw.slice();
  clipboard.copy(event); assert.ok(prevented); state.scoreTrack=dest; state.insertionCursor={tick:768,channel:1}; clipboard.paste(event);
  assert.equal(error,undefined); assert.equal(doc.noteOrder.count(dest),before+2); assert.equal(selected.ids.length,2);
  const inserted=selected.ids.map(id=>doc.noteOrder.byId(id));
  assert.deepEqual(inserted.map(n=>[n.on.tick,n.off.tick,n.on.data[1],n.on.data[2],n.on.data[0]&15]),[[768,816,76,85,1],[816,864,78,85,1]]);
  history.undo(); assert.equal(doc.noteOrder.count(dest),before); history.redo(); assert.equal(doc.noteOrder.count(dest),before+2);
  assert.deepEqual(parseMidiDocument(serializeMidiDocument(doc)).chunks[0].raw,sourceBytes);
  const count=doc.noteOrder.count(dest); clipboard.paste(event); assert.match(error.message,/overlaps/); assert.equal(doc.noteOrder.count(dest),count);
 } finally { globalThis.document=previous; }
});

test('failed clipboard write does not cut notes', () => {
 const root={isConnected:true,contains:()=>true}, doc=parseMidiDocument(createThreeTrackFixture()), track=doc.tracks[0]; let deleted=false, failure;
 const context={midiRoot:root,midiDocument:doc,scoreTrack:track,trackVisibility:{isVisible:()=>true},currentNotesData:doc.noteOrder.range(track,0,1).map(note=>({note}))};
 const previous=globalThis.document; globalThis.document={querySelector:()=>null};
 try { createMidiClipboard(context,{isActive:()=>true,getSelectedIndices:()=>[0],deleteSelectedNotes:()=>{deleted=true;},reportMidiEditError:e=>{failure=e;}}).cut({target:root,clipboardData:{setData:()=>{throw Error('denied');}},preventDefault:()=>{}}); assert.equal(deleted,false); assert.equal(failure.message,'denied'); }
 finally { globalThis.document=previous; }
});

test('cut and paste preserve passage timing and can be undone independently', () => {
 const doc=parseMidiDocument(createThreeTrackFixture()), track=doc.tracks[0], history=createMidiHistory(doc), root={isConnected:true,contains:()=>true};
 const chosen=doc.noteOrder.range(track,0,2), state={midiRoot:root,midiDocument:doc,midiHistory:history,scoreTrack:track,trackVisibility:{isVisible:()=>true},currentNotesData:chosen.map(note=>({note})),insertionCursor:{tick:192,channel:0},statusDiv:{}};
 let content='', error; const noop=()=>{}, previous=globalThis.document; globalThis.document={querySelector:()=>null};
 try {
  const actions={isActive:()=>true,getSelectedIndices:()=>[0,1],selectionSnapshot:()=>({ids:[]}),deleteSelectedNotes:()=>history.edit(chosen.map(note=>({note,delete:true}))),rebuildScoreView:noop,renderSheetMusic:noop,restoreSelection:noop,syncMidiDirty:noop,syncMIDIToolbarState:noop,reportMidiEditError:e=>{error=e;}};
  const clip=createMidiClipboard(state,actions), event={target:root,clipboardData:{setData:(_,s)=>{content=s;},getData:()=>content},preventDefault:noop};
  clip.cut(event); assert.ok(chosen.every(note=>note.on.deleted)); clip.paste(event); assert.equal(error,undefined);
  assert.deepEqual(doc.noteOrder.range(track,1,2).map(note=>[note.on.tick,note.on.data[1]]),[[192,76],[240,78]]);
  history.undo(); assert.ok(chosen.every(note=>note.on.deleted)); history.undo(); assert.ok(chosen.every(note=>!note.on.deleted));
  history.redo(); history.redo(); assert.equal(doc.noteOrder.range(track,1,1)[0].on.tick,192);
 } finally { globalThis.document=previous; }
});

test('cross-track copy and paste preserve channel and track offsets as one history entry', () => {
 const doc=parseMidiDocument(createThreeTrackFixture()), history=createMidiHistory(doc), root={isConnected:true,contains:()=>true}, a=doc.noteOrder.range(doc.tracks[0],0,1)[0], b=doc.noteOrder.range(doc.tracks[1],0,1)[0];
 const state={midiRoot:root,midiDocument:doc,midiHistory:history,scoreTrack:doc.tracks[0],trackVisibility:{isVisible:()=>true},currentNotesData:[{note:a}],insertionCursor:{tick:0,channel:0},statusDiv:{}};
 let payload='',error,selected;const noop=()=>{},previous=globalThis.document;globalThis.document={querySelector:()=>null};
 try {
  const actions={isActive:()=>true,getSelectedIndices:()=>[0],selectionSnapshot:()=>({ids:[a.id,b.id],primary:a.id,anchor:a.id,cursor:state.insertionCursor}),deleteSelectedNotes:noop,rebuildScoreView:noop,renderSheetMusic:noop,restoreSelection:s=>{selected=s;},syncMidiDirty:noop,syncMIDIToolbarState:noop,reportMidiEditError:e=>{error=e;}};
  const clipboard=createMidiClipboard(state,actions), event={target:root,clipboardData:{setData:(_,value)=>{payload=value;},getData:()=>payload},preventDefault:noop};
  clipboard.copy(event);state.scoreTrack=doc.tracks[1];state.insertionCursor={tick:768,channel:1};clipboard.paste(event);assert.equal(error,undefined);
  const inserted=selected.ids.map(id=>doc.noteOrder.byId(id));assert.deepEqual(inserted.map(n=>[n.track.index,n.on.tick,n.on.data[1],n.on.data[0]&15,n.on.data[2]]),[[1,768,76,0,85],[2,768,60,1,85]]);
  history.undo();assert.ok(inserted.every(n=>n.on.deleted));history.redo();assert.ok(inserted.every(n=>!n.on.deleted));
  state.scoreTrack=doc.tracks[2];const count=doc.notes.length;clipboard.paste(event);assert.match(error.message,/enough visible/);assert.equal(doc.notes.length,count);
 } finally {globalThis.document=previous;}
});
