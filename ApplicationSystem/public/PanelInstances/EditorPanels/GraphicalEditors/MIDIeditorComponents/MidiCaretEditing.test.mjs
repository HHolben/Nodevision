// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiCaretEditing.test.mjs
// These tests exercise onset-based cursor navigation and the actual editor deletion commands using disposable multitrack MIDI events. They check non-ripple timing, history, and isolation from unrelated tracks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMidiDocument, serializeMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { insertionBoundary, moveOnsetBoundary, resolveInsertionBoundary } from './MidiInsertionCursor.mjs';
import { createMidiEditorCommands } from './MidiEditorCommands.mjs';
import { createMidiEditorSelection } from './MidiEditorSelection.mjs';
import { orderedMusicalEvents } from './MidiInferredRests.mjs';
import { createMidiEditorCursor } from './MidiEditorCursor.mjs';
import { prepareRestChange } from './MidiRests.mjs';
import { prepareSequentialInsert } from './MidiSequentialInsert.mjs';
import { lyricsForTrack } from './MidiLyrics.mjs';
const chunk=a=>[77,84,114,107,0,0,0,a.length,...a];
const fixture=()=>parseMidiDocument(Uint8Array.from([77,84,104,100,0,0,0,6,0,1,0,2,0,96,...chunk([0,144,48,90,0,144,52,90,96,128,48,0,0,128,52,0,96,144,55,80,96,128,55,0,0,255,47,0]),...chunk([0,145,72,90,96,129,72,0,0,255,47,0])]).buffer);
function setup() {
 const doc=fixture(), track=doc.tracks[0], state={midiDocument:doc,scoreTrack:track,midiHistory:createMidiHistory(doc),trackVisibility:{isVisible:()=>true},playbackState:{status:'stopped'},insertionCursor:insertionBoundary(doc,track,0),currentNotesData:[],statusDiv:{}};
 const rebuild=()=>{state.currentNotesData=doc.noteOrder.range(track,0,doc.noteOrder.count(track)).map(note=>({note,midi:note.on.data[1],duration:'q'}));}; rebuild();
 const selection=createMidiEditorSelection({getDocument:()=>doc,getTrack:()=>track,getNotes:()=>state.currentNotesData,getCursor:()=>state.insertionCursor,setCursor:c=>state.insertionCursor=c});
 const noop=()=>{}, actions={selection,viewportAnchor:()=>null,noteIsVisible:()=>false,durationTicks:value=>({q:96,h:192,w:384,'8':48,qd:144}[value] ?? 96),selectionSnapshot:selection.selectionSnapshot,cursorSnapshotAt:rank=>insertionBoundary(doc,track,rank),reportMidiEditError:e=>{throw e;},updateStructureView:rebuild,restoreSelection:selection.restoreSelection,refreshNoteHighlights:noop,scrollNoteIntoView:noop,syncMidiDirty:noop,syncMIDIToolbarState:noop,getSelectedIndices:selection.getSelectedIndices,stopPlayback:noop,incrementalBatchIsPractical:()=>false,rebuildScoreView:rebuild,renderSheetMusic:noop,restoreViewportAnchor:noop,updateDurationSystems:noop};
 return {doc,track,state,selection,commands:createMidiEditorCommands(state,actions)};
}
test('navigation skips chord members and handles score ends without modifying data',()=>{
 const doc=fixture(),track=doc.tracks[0],bytes=new Uint8Array(serializeMidiDocument(doc));
 assert.equal(moveOnsetBoundary(doc,track,0,-1),0); assert.equal(moveOnsetBoundary(doc,track,0,1),2);
 assert.equal(moveOnsetBoundary(doc,track,2,1),3); assert.equal(moveOnsetBoundary(doc,track,3,1),3);
 assert.equal(moveOnsetBoundary(doc,track,3,-1),2); assert.equal(moveOnsetBoundary(doc,track,2,-1),0);
 assert.deepEqual(new Uint8Array(serializeMidiDocument(doc)),bytes);
});
test('staff movement preserves a chord selection, times and cross-track notes in one history entry',()=>{
 const {doc,track,state,selection,commands}=setup(),[a,b]=doc.noteOrder.range(track,0,2),other=doc.notes.find(note=>note.track!==track);
 selection.restoreSelection({ids:[a.id,b.id,other.id],primary:a.id,anchor:a.id,cursor:state.insertionCursor});
 assert.equal(commands.transposeSelectedNotes(1),true);
 assert.deepEqual([a.on.data[1],b.on.data[1],other.on.data[1]],[50,53,74]);assert.deepEqual([a.on.tick,a.off.tick,b.on.tick,b.off.tick],[0,96,0,96]);
 assert.deepEqual([...selection.state.ids],[a.id,b.id,other.id]);state.midiHistory.undo();assert.deepEqual([a.on.data[1],b.on.data[1],other.on.data[1]],[48,52,72]);
 state.midiHistory.redo();assert.deepEqual([a.on.data[1],b.on.data[1],other.on.data[1]],[50,53,74]);
});
test('staff movement ignores selected rests and rejects out-of-range groups atomically',()=>{
 const {doc,track,state,selection,commands}=setup(),[a,b]=doc.noteOrder.range(track,0,2);
 const rests=prepareRestChange(doc,[{track,tick:96,duration:'q'}]);state.midiHistory.trackChange(rests);
 selection.selectRest(rests.rests[0]);selection.addIndexToSelection(0);commands.transposeSelectedNotes(1);
 assert.equal(a.on.data[1],50);assert.equal(rests.rests[0].tick,96);assert.ok(selection.state.ids.has(rests.rests[0].id));
 state.midiHistory.undo();a.on.data[1]=a.off.data[1]=127;
 selection.restoreSelection({ids:[a.id,b.id],primary:a.id,anchor:a.id,cursor:state.insertionCursor});
 assert.throws(()=>commands.transposeSelectedNotes(1),/pitch range/);assert.deepEqual([a.on.data[1],b.on.data[1]],[127,52]);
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
test('structural shortcuts remove the same selected chord or the event on the appropriate side of the caret',()=>{
 for(const backward of [false,true]){
  const {doc,track,state,selection,commands}=setup();selection.setSelectionFromIndices([0,1]);
  assert.equal(commands.rippleDelete(backward),true);assert.equal(doc.noteOrder.count(track),1);assert.equal(doc.noteOrder.range(track,0,1)[0].on.tick,96);
  state.midiHistory.undo();assert.equal(doc.noteOrder.count(track),3);state.midiHistory.redo();assert.equal(doc.noteOrder.count(track),1);
 }
 for(const backward of [false,true]){
  const {doc,track,state,commands}=setup();if(backward)state.insertionCursor={...insertionBoundary(doc,track,2),tick:96};
  assert.equal(commands.rippleDelete(backward),true);assert.equal(doc.noteOrder.count(track),1);assert.equal(doc.noteOrder.range(track,0,1)[0].on.tick,96);
 }
});
test('structural shortcuts remove selected chord tones and separate notes without deleting unselected notes',()=>{
 for(const backward of [false,true]) {
  const {doc,track,state,selection,commands}=setup(),[a,b,c]=doc.noteOrder.range(track,0,3);
  selection.selectSingleIndex(0);assert.equal(commands.rippleDelete(backward),true);
  assert.equal(a.on.deleted,true);assert.deepEqual([b.on.tick,b.off.tick,c.on.tick],[0,96,96]);
  state.midiHistory.undo();assert.equal(a.on.deleted,false);assert.equal(c.on.tick,192);
  selection.restoreSelection({ids:[a.id,c.id],primary:c.id,anchor:a.id,cursor:state.insertionCursor});assert.equal(commands.rippleDelete(backward),true);
  assert.equal(a.on.deleted,true);assert.equal(c.on.deleted,true);assert.equal(b.on.deleted,false);assert.deepEqual([b.on.tick,b.off.tick],[0,96]);
  state.midiHistory.undo();assert.equal(a.on.deleted,false);assert.equal(c.on.deleted,false);state.midiHistory.redo();assert.equal(a.on.deleted,true);assert.equal(b.on.deleted,false);
 }
});
test('both structural shortcuts remove unequal nonconsecutive rests from original time in one transaction',()=>{
 for(const backward of [false,true]){
  const {doc,track,state,selection,commands}=setup(),history=state.midiHistory,afterGap=doc.noteOrder.range(track,2,1)[0];
  const rests=prepareRestChange(doc,[{track,tick:96,duration:'8'},{track,tick:288,duration:'h'}]);history.trackChange(rests);
  const appended=prepareSequentialInsert(doc,track,{tick:480,duration:96,pitch:60});history.trackChange(appended);
  history.setLyric(track,null,192,'middle');history.setLyric(track,null,480,'last');
  selection.selectRest(rests.rests[0]);selection.selectRest(rests.rests[1],true);assert.equal(selection.state.ids.size,2);
  assert.equal(commands.deleteAtCursor(),false);assert.equal(commands.rippleDelete(backward),true);
  assert.deepEqual([afterGap.on.tick,appended.note.on.tick],[144,240]);assert.deepEqual(lyricsForTrack(track).map(l=>[l.tick,l.text]),[[144,'middle'],[240,'last']]);
  assert.equal(rests.rests.every(r=>r.deleted),true);history.undo();assert.deepEqual([afterGap.on.tick,appended.note.on.tick],[192,480]);assert.equal(rests.rests.every(r=>!r.deleted),true);
  history.redo();assert.deepEqual([afterGap.on.tick,appended.note.on.tick],[144,240]);
 }
});
test('separate inferred rests including a whole silent measure close their original intervals',()=>{
 const {doc,track,state,selection,commands}=setup(),history=state.midiHistory,afterGap=doc.noteOrder.range(track,2,1)[0];
 history.extendTrackEnd(track,768);const last=prepareSequentialInsert(doc,track,{tick:768,duration:96,pitch:60});history.trackChange(last);
 const events=orderedMusicalEvents(doc,track),first=events.find(e=>e.tick===96&&e.rest?.inferred)?.rest,measure=events.find(e=>e.tick===384&&e.rest?.inferred)?.rest;
 assert.equal(first?.ticks,96);assert.equal(measure?.ticks,384);selection.selectRest(first);selection.selectRest(measure,true);assert.equal(selection.state.ids.size,2);
 assert.equal(commands.rippleDelete(false),true);assert.deepEqual([afterGap.on.tick,last.note.on.tick],[96,288]);
 history.undo();assert.deepEqual([afterGap.on.tick,last.note.on.tick],[192,768]);history.redo();assert.deepEqual([afterGap.on.tick,last.note.on.tick],[96,288]);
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

test('rest insertion shifts the following chord and persists trailing time through history',()=>{
 const {doc,track,state,commands}=setup(), original=track.endEvent.tick;
 commands.insertRest(); assert.equal(state.insertionCursor.tick,96); assert.deepEqual(doc.noteOrder.range(track,0,2).map(note=>note.on.tick),[96,96]);
 state.midiHistory.undo(); assert.equal(track.endEvent.tick,original);
 state.insertionCursor=insertionBoundary(doc,track,3); commands.insertRest();
 assert.equal(track.endEvent.tick,original+96); assert.equal(state.insertionCursor.tick,original+96);
 assert.equal(parseMidiDocument(serializeMidiDocument(doc)).tracks[0].endEvent.tick,original+96);
 state.midiHistory.undo(); assert.equal(track.endEvent.tick,original); state.midiHistory.redo(); assert.equal(track.endEvent.tick,original+96);
});
test('erasing an authored rest is a no-op and duration remains undoable',()=>{
 const {doc,track,state,selection,commands}=setup();
 state.insertionCursor=insertionBoundary(doc,track,3); commands.insertRest();
 const rest=doc.rests.find(item=>!item.deleted); assert.equal(rest.tick,288); assert.equal(rest.duration,'q');
 selection.selectRest(rest); commands.setSelectedDuration('8'); assert.equal(rest.duration,'8');
 assert.equal(commands.deleteAtCursor(false),false); assert.equal(rest.deleted,false);
 state.midiHistory.undo(); assert.equal(rest.duration,'q');
 state.midiHistory.redo(); assert.equal(rest.duration,'8');
 assert.equal(parseMidiDocument(serializeMidiDocument(doc)).rests.length,1);
});
test('inferred rests select without writing metadata and materialize only when changed',()=>{
 const {doc,track,state,selection,commands}=setup();
 const rest=orderedMusicalEvents(doc,track).find(item=>item.rest?.inferred && item.tick===96).rest;
 selection.selectRest(rest); assert.equal(selection.state.type,'rest'); assert.equal(doc.rests.length,0);
 commands.setSelectedDuration('q'); assert.equal(doc.rests.length,0); assert.equal(state.midiHistory.canUndo,false);
 commands.setSelectedDuration('8'); assert.equal(doc.rests.filter(item=>!item.deleted).length,1);
 assert.equal(doc.rests[0].tick,96); assert.equal(doc.rests[0].duration,'8'); assert.ok(selection.state.ids.has(doc.rests[0].id));
 state.midiHistory.undo(); assert.equal(doc.rests[0].deleted,true); state.midiHistory.redo(); assert.equal(doc.rests[0].duration,'8');
});
test('erasing inferred silence leaves the score and history unchanged',()=>{
 const {doc,track,state,selection,commands}=setup(), before=doc.notes.map(note=>[note.on.tick,note.off.tick]);
 const rest=orderedMusicalEvents(doc,track).find(item=>item.rest?.inferred && item.tick===96).rest;
 selection.selectRest(rest); assert.equal(commands.deleteAtCursor(),false);
 assert.deepEqual(doc.notes.map(note=>[note.on.tick,note.off.tick]),before);
 assert.equal(orderedMusicalEvents(doc,track).some(item=>item.rest?.inferred && item.tick===96),true);
 assert.equal(doc.rests.length,0);assert.equal(state.midiHistory.canUndo,false);
});
test('shift ranges and shift arrows include inferred rests and complete onset chords',()=>{
 const {doc,track,state,selection}=setup();
 selection.selectSingleIndex(0); selection.selectRangeToIndex(2);
 assert.ok([...selection.state.ids].some(id=>/^inferred:\d+:96:/.test(String(id))));
 assert.equal(selection.state.ids.size,4);
 selection.clearNoteSelection(); state.insertionCursor=insertionBoundary(doc,track,0);
 state.multitrackLayout={staves:[]};
 const cursor=createMidiEditorCursor(state,{selection,clearNoteSelection:selection.clearNoteSelection,refreshNoteHighlights(){},isActive:()=>false});
 assert.equal(cursor.moveInsertionCursor(1,true),true); assert.equal(selection.state.ids.size,2);
 assert.equal(cursor.moveInsertionCursor(1,true),true);
 assert.ok([...selection.state.ids].some(id=>/^inferred:\d+:96:/.test(String(id))));
});
test('mixed note and inferred rest edits and deletion are atomic',()=>{
 const {doc,track,state,selection,commands}=setup();
 const note=doc.noteOrder.range(track,0,1)[0], rest=orderedMusicalEvents(doc,track).find(item=>item.rest?.inferred && item.tick===96).rest;
 selection.selectRest(rest); selection.addIndexToSelection(0);
 commands.setSelectedDuration('8'); assert.equal(note.off.tick,48); assert.equal(doc.rests.find(item=>!item.deleted).duration,'8');
 state.midiHistory.undo(); assert.equal(note.off.tick,96); assert.equal(doc.rests.filter(item=>!item.deleted).length,0);
 state.midiHistory.redo(); assert.equal(note.off.tick,48); state.midiHistory.undo();
 selection.selectRest(rest); selection.addIndexToSelection(0); assert.equal(commands.deleteAtCursor(),true);
 assert.equal(note.on.deleted,true); assert.ok(!doc.rests.some(item=>!item.deleted));
 state.midiHistory.undo(); assert.equal(note.on.deleted,false); assert.ok(!doc.rests.some(item=>!item.deleted));
});
test('left and right visit authored and inferred rest boundaries',()=>{
 const {doc,track,state,selection}=setup();
 state.midiHistory.trackChange(prepareRestChange(doc,[{track,tick:96,duration:'8d'}]));
 state.insertionCursor={...insertionBoundary(doc,track,2),tick:96}; state.multitrackLayout={staves:[]};
 const cursor=createMidiEditorCursor(state,{selection,clearNoteSelection:selection.clearNoteSelection,refreshNoteHighlights(){},isActive:()=>false});
 cursor.moveInsertionCursor(1); assert.equal(state.insertionCursor.tick,168);
 cursor.moveInsertionCursor(1); assert.equal(state.insertionCursor.tick,192);
 cursor.moveInsertionCursor(-1); assert.equal(state.insertionCursor.tick,168);
});
test('explicit cross-track deletion is atomic and hidden tracks are protected',()=>{
 const {doc,track,state,selection,commands}=setup(), a=doc.noteOrder.range(track,0,1)[0], b=doc.noteOrder.range(doc.tracks[1],0,1)[0];
 selection.restoreSelection({ids:[a.id,b.id],primary:a.id,anchor:a.id,cursor:state.insertionCursor});
 state.trackVisibility.isVisible=t=>t===track;
 assert.throws(()=>commands.deleteAtCursor(false),/Show selected tracks/); assert.ok(!a.on.deleted && !b.on.deleted);
 state.trackVisibility.isVisible=()=>true; assert.equal(commands.deleteAtCursor(false),true); assert.ok(a.on.deleted && b.on.deleted);
 state.midiHistory.undo(); assert.ok(!a.on.deleted && !b.on.deleted); state.midiHistory.redo(); assert.ok(a.on.deleted && b.on.deleted);
});

test('duration commands set entry length or atomically edit selected notes and undo',()=>{
 const {doc,track,state,selection,commands}=setup();
 commands.setSelectedDuration('8'); assert.equal(state.entryDuration,'8');
 selection.setSelectionFromIndices([0,1]); commands.setSelectedDuration('qd');
 assert.deepEqual(doc.noteOrder.range(track,0,2).map(n=>n.off.tick),[144,144]);
 state.midiHistory.undo(); assert.deepEqual(doc.noteOrder.range(track,0,2).map(n=>n.off.tick),[96,96]);
 state.midiHistory.redo(); assert.deepEqual(doc.noteOrder.range(track,0,2).map(n=>n.off.tick),[144,144]);
 const reopened=parseMidiDocument(serializeMidiDocument(doc));
 assert.deepEqual(reopened.noteOrder.range(reopened.tracks[0],0,2).map(n=>n.off.tick),[144,144]);
});
test('duration expansion and sequential insertion move later events',()=>{
 const {doc,track,state,selection,commands}=setup();
 selection.selectSingleIndex(0); commands.setSelectedDuration('w');
 assert.equal(doc.noteOrder.range(track,0,1)[0].off.tick,384);
 assert.equal(doc.noteOrder.range(track,2,1)[0].on.tick,480);
 state.midiHistory.undo();assert.equal(doc.noteOrder.range(track,0,1)[0].off.tick,96);
 selection.clearNoteSelection(); state.insertionCursor={...insertionBoundary(doc,track,2),tick:96};
 commands.insertNote(60,'h'); assert.equal(doc.noteOrder.count(track),4);
 assert.equal(doc.noteOrder.range(track,3,1)[0].on.tick,384);
 state.midiHistory.undo(); assert.equal(doc.noteOrder.count(track),3); assert.equal(doc.noteOrder.range(track,2,1)[0].on.tick,192);
});
test('cross-track duration edits are one history entry and protect hidden tracks',()=>{
 const {doc,track,state,selection,commands}=setup(), first=doc.notes[0], other=doc.notes.find(note=>note.track!==track);
 selection.restoreSelection({ids:[first.id,other.id],primary:first.id,anchor:first.id,cursor:state.insertionCursor});
 state.trackVisibility.isVisible=t=>t===track;
 assert.throws(()=>commands.setSelectedDuration('8'),/Show all selected tracks/);
 assert.deepEqual([first.off.tick,other.off.tick],[96,96]);
 state.trackVisibility.isVisible=()=>true; commands.setSelectedDuration('8');
 assert.deepEqual([first.off.tick,other.off.tick],[48,48]);
 state.midiHistory.undo(); assert.deepEqual([first.off.tick,other.off.tick],[96,96]);
 state.midiHistory.redo(); assert.deepEqual([first.off.tick,other.off.tick],[48,48]);
});
