// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiCaretEditing.test.mjs
// These tests exercise onset-based cursor navigation and the actual editor deletion commands using disposable multitrack MIDI events. They check non-ripple timing, history, and isolation from unrelated tracks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMidiDocument, serializeMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { insertionBoundary, moveOnsetBoundary, resolveInsertionBoundary } from './MidiInsertionCursor.mjs';
import { createMidiEditorCommands } from './MidiEditorCommands.mjs';
import { createMidiEditorSelection } from './MidiEditorSelection.mjs';
const chunk=a=>[77,84,114,107,0,0,0,a.length,...a];
const fixture=()=>parseMidiDocument(Uint8Array.from([77,84,104,100,0,0,0,6,0,1,0,2,0,96,...chunk([0,144,48,90,0,144,52,90,96,128,48,0,0,128,52,0,96,144,55,80,96,128,55,0,0,255,47,0]),...chunk([0,145,72,90,96,129,72,0,0,255,47,0])]).buffer);
function setup() {
 const doc=fixture(), track=doc.tracks[0], state={midiDocument:doc,scoreTrack:track,midiHistory:createMidiHistory(doc),trackVisibility:{isVisible:()=>true},playbackState:{status:'stopped'},insertionCursor:insertionBoundary(doc,track,0),currentNotesData:[],statusDiv:{}};
 const rebuild=()=>{state.currentNotesData=doc.noteOrder.range(track,0,doc.noteOrder.count(track)).map(note=>({note,midi:note.on.data[1],duration:'q'}));}; rebuild();
 const selection=createMidiEditorSelection({getDocument:()=>doc,getTrack:()=>track,getNotes:()=>state.currentNotesData,getCursor:()=>state.insertionCursor,setCursor:c=>state.insertionCursor=c});
 const noop=()=>{}, actions={selection,viewportAnchor:()=>null,noteIsVisible:()=>false,durationTicks:()=>96,selectionSnapshot:selection.selectionSnapshot,cursorSnapshotAt:rank=>insertionBoundary(doc,track,rank),reportMidiEditError:e=>{throw e;},updateStructureView:rebuild,restoreSelection:selection.restoreSelection,refreshNoteHighlights:noop,scrollNoteIntoView:noop,syncMidiDirty:noop,syncMIDIToolbarState:noop,getSelectedIndices:selection.getSelectedIndices,stopPlayback:noop,incrementalBatchIsPractical:()=>false,rebuildScoreView:rebuild,renderSheetMusic:noop,restoreViewportAnchor:noop,updateDurationSystems:noop};
 return {doc,track,state,selection,commands:createMidiEditorCommands(state,actions)};
}
test('navigation skips chord members and handles score ends without modifying data',()=>{
 const doc=fixture(),track=doc.tracks[0],bytes=new Uint8Array(serializeMidiDocument(doc));
 assert.equal(moveOnsetBoundary(doc,track,0,-1),0); assert.equal(moveOnsetBoundary(doc,track,0,1),2);
 assert.equal(moveOnsetBoundary(doc,track,2,1),3); assert.equal(moveOnsetBoundary(doc,track,3,1),3);
 assert.equal(moveOnsetBoundary(doc,track,3,-1),2); assert.equal(moveOnsetBoundary(doc,track,2,-1),0);
 assert.deepEqual(new Uint8Array(serializeMidiDocument(doc)),bytes);
});
test('forward and backward deletion remove onset groups without ripple and undo restores them',()=>{
 const {doc,track,state,commands}=setup(), other=doc.chunks[1].raw.slice();
 assert.equal(commands.deleteAtCursor(false),true); assert.equal(doc.noteOrder.count(track),1);
 assert.equal(doc.noteOrder.range(track,0,1)[0].on.tick,192); assert.equal(state.insertionCursor.tick,0);
 state.midiHistory.undo(); assert.equal(doc.noteOrder.count(track),3); state.midiHistory.redo();
 assert.deepEqual(parseMidiDocument(serializeMidiDocument(doc)).chunks[1].raw,other);
});
test('backspace deletes selection and onset groups, boundaries are harmless',()=>{
 const {doc,track,state,selection,commands}=setup();
 assert.equal(commands.backspaceNote(),false); state.insertionCursor=insertionBoundary(doc,track,2);
 assert.equal(commands.backspaceNote(),true); assert.equal(doc.noteOrder.count(track),1);
 assert.equal(resolveInsertionBoundary(doc,state.insertionCursor).rank,0);
 selection.selectSingleIndex(0); assert.equal(commands.backspaceNote(),true); assert.equal(doc.noteOrder.count(track),0);
 assert.equal(commands.deleteAtCursor(false),false);
});
test('appending at the track end can extend it and history restores the original end',()=>{
 const doc=fixture(),track=doc.tracks[0],h=createMidiHistory(doc),note=doc.noteOrder.range(track,2,1)[0],end=track.endEvent.tick;
 const inserted=h.insert(note,57,96,null,{track,tick:end,channel:0}); assert.equal(inserted.on.tick,end); assert.equal(track.endEvent.tick,end+96);
 h.undo(); assert.equal(track.endEvent.tick,end); h.redo(); assert.equal(track.endEvent.tick,end+96);
});
test('editor insertion advances the caret and can continue at the track end',()=>{
 const {doc,track,state,commands}=setup(); state.insertionPitch=57; state.insertionCursor=insertionBoundary(doc,track,3);
 commands.insertNote(); assert.equal(doc.noteOrder.count(track),4); assert.equal(state.insertionCursor.tick,384);
 commands.insertNote(59); assert.equal(doc.noteOrder.count(track),5); assert.equal(state.insertionCursor.tick,480);
 assert.deepEqual(doc.noteOrder.range(track,3,2).map(note=>[note.on.tick,note.off.tick]),[[288,384],[384,480]]);
});
test('insertion in a later empty measure extends only a final end marker',()=>{
 const doc=fixture(),track=doc.tracks[0],history=createMidiHistory(doc),last=doc.noteOrder.range(track,2,1)[0],end=track.endEvent.tick;
 const note=history.insert(last,57,96,null,{track,tick:end+96,channel:0}); assert.equal(note.on.tick,end+96); assert.equal(track.endEvent.tick,end+192);
 history.undo(); assert.equal(track.endEvent.tick,end);
 const foreign={id:doc.nextId++,tick:end+1,order:track.nextOrder++,data:[255,1,1,65]};track.events.push(foreign);
 assert.throws(()=>history.insert(last,57,96,null,{track,tick:end+96,channel:0}),/end of the track/);
 assert.equal(track.endEvent.tick,end); assert.equal(foreign.deleted,undefined);
});

test('rest advances through silence, rejects sounding intervals, and persists trailing time through history',()=>{
 const {doc,track,state,commands}=setup(), original=track.endEvent.tick;
 assert.throws(()=>commands.insertRest(),/sounding/); assert.equal(state.insertionCursor.tick,0);
 state.insertionCursor=insertionBoundary(doc,track,3); commands.insertRest();
 assert.equal(track.endEvent.tick,original+96); assert.equal(state.insertionCursor.tick,original+96);
 assert.equal(parseMidiDocument(serializeMidiDocument(doc)).tracks[0].endEvent.tick,original+96);
 state.midiHistory.undo(); assert.equal(track.endEvent.tick,original); state.midiHistory.redo(); assert.equal(track.endEvent.tick,original+96);
});
test('explicit cross-track deletion is atomic and hidden tracks are protected',()=>{
 const {doc,track,state,selection,commands}=setup(), a=doc.noteOrder.range(track,0,1)[0], b=doc.noteOrder.range(doc.tracks[1],0,1)[0];
 selection.restoreSelection({ids:[a.id,b.id],primary:a.id,anchor:a.id,cursor:state.insertionCursor});
 state.trackVisibility.isVisible=t=>t===track;
 assert.throws(()=>commands.deleteAtCursor(false),/Show selected tracks/); assert.ok(!a.on.deleted && !b.on.deleted);
 state.trackVisibility.isVisible=()=>true; assert.equal(commands.deleteAtCursor(false),true); assert.ok(a.on.deleted && b.on.deleted);
 state.midiHistory.undo(); assert.ok(!a.on.deleted && !b.on.deleted); state.midiHistory.redo(); assert.ok(a.on.deleted && b.on.deleted);
});
