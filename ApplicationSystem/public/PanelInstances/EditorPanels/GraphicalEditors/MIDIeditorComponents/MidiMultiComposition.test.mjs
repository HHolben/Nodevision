// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMultiComposition.test.mjs
// These tests exercise multistaff composition, timed caret navigation, undo, clef changes, and viewport scaling using disposable MIDI documents. They invoke production editing and layout modules without requiring a browser process.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createThreeTrackFixture } from './MidiMultiFixture.mjs';
import { parseMidiDocument } from './MidiDocument.mjs';
import { createMidiTrackVisibility } from './MidiTrackVisibility.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { renderMultiScore } from './MidiMultiRenderer.mjs';
import { measureMarks } from './MidiMultiLayout.mjs';

test('caret navigates timed silence and empty-track positions without changing history', async () => {
 const { createMidiEditorCursor } = await import('./MidiEditorCursor.mjs');
 const { insertionBoundary } = await import('./MidiInsertionCursor.mjs');
 const { createMultiLayout } = await import('./MidiMultiLayout.mjs');
 const { createMidiHistory } = await import('./MidiHistory.mjs');
 const doc=parseMidiDocument(createThreeTrackFixture()), track=doc.tracks[1], history=createMidiHistory(doc), visibility=createMidiTrackVisibility();
 const state={midiDocument:doc,midiHistory:history,scoreTrack:track,insertionCursor:insertionBoundary(doc,track,2),currentNotesData:[{},{},{}],multitrackLayout:createMultiLayout(doc,visibility,track,700)};
 const selection={state:{ids:new Set()}};
 const cursor=createMidiEditorCursor(state,{selection,isActive:()=>false,clearNoteSelection(){},refreshNoteHighlights(){},scrollNoteIntoView(){}});
 assert.equal(state.insertionCursor.tick,576); cursor.moveInsertionCursor(1); assert.equal(state.insertionCursor.tick,672);
 cursor.moveInsertionCursor(1); assert.equal(state.insertionCursor.tick,768); cursor.moveInsertionCursor(-1); assert.equal(state.insertionCursor.tick,672);
 assert.equal(history.dirty,false);
 const empty=history.addTrack(3); history.markSaved(); state.scoreTrack=empty; state.currentNotesData=[];
 state.insertionCursor=insertionBoundary(doc,empty,0,3); state.multitrackLayout=createMultiLayout(doc,visibility,empty,700);
 cursor.moveInsertionCursor(1); assert.equal(state.insertionCursor.tick,96); assert.equal(history.dirty,false);
});

test('shift navigation expands and contracts note selection around a stable caret anchor', async () => {
 const { createMidiEditorCursor } = await import('./MidiEditorCursor.mjs');
 const { createMidiEditorSelection } = await import('./MidiEditorSelection.mjs');
 const { insertionBoundary } = await import('./MidiInsertionCursor.mjs');
 const { createMultiLayout } = await import('./MidiMultiLayout.mjs');
 const doc=parseMidiDocument(createThreeTrackFixture()), track=doc.tracks[0], history=createMidiHistory(doc);
 const state={midiDocument:doc,scoreTrack:track,insertionCursor:insertionBoundary(doc,track,0),currentNotesData:doc.noteOrder.range(track,0,doc.noteOrder.count(track)).map(note=>({note})),multitrackLayout:createMultiLayout(doc,createMidiTrackVisibility(),track,700)};
 const selection=createMidiEditorSelection({getDocument:()=>doc,getTrack:()=>track,getNotes:()=>state.currentNotesData,getCursor:()=>state.insertionCursor,setCursor:c=>state.insertionCursor=c});
 const cursor=createMidiEditorCursor(state,{selection,clearNoteSelection:selection.clearNoteSelection,refreshNoteHighlights(){}});
 cursor.moveInsertionCursor(1,true); assert.deepEqual(selection.getSelectedIndices(),[0]);
 cursor.moveInsertionCursor(1,true); assert.deepEqual(selection.getSelectedIndices(),[0,1]);
 cursor.moveInsertionCursor(-1,true); assert.deepEqual(selection.getSelectedIndices(),[0]);
 cursor.moveInsertionCursor(-1,true); assert.deepEqual(selection.getSelectedIndices(),[]); assert.equal(history.dirty,false);
});

test('measure marks follow time-signature changes without changing the shared tick axis', () => {
 const doc=parseMidiDocument(createThreeTrackFixture());
 doc.tracks[0].events.push({id:doc.nextId++,tick:384,order:100,data:[255,88,4,3,2,24,8]});
 assert.deepEqual(measureMarks(doc,1536).map(item=>[item.tick,item.signature]),[[0,'4/4'],[384,'3/4'],[672,null],[960,null],[1248,null]]);
});

test('changing an inactive staff clef redraws it without changing the active clef', async () => {
 const { createMidiEditorCommands } = await import('./MidiEditorCommands.mjs');
 const doc=parseMidiDocument(createThreeTrackFixture()), active=doc.tracks[2], other=doc.tracks[1], history=createMidiHistory(doc);
 const state={midiDocument:doc,midiHistory:history,scoreTrack:active,currentClef:'bass',multitrackLayout:{},midiLayers:{refresh(){}}};
 let redraws=0, dirty=0;
 const commands=createMidiEditorCommands(state,{selectionSnapshot:()=>null,renderSheetMusic:()=>redraws++,syncMidiDirty:()=>dirty++,reportMidiEditError:error=>{throw error;}});
 commands.setClef('tenor',other); assert.equal(state.currentClef,'bass'); assert.equal(redraws,1); assert.equal(dirty,1);
 const { trackClef } = await import('./MidiClefs.mjs'); assert.equal(trackClef(other),'tenor'); assert.equal(trackClef(active),'bass');
 history.undo(); assert.equal(trackClef(other),'alto');
});

test('measure and track edge navigation uses the active time signature without edits', async () => {
 const { createMidiEditorCursor } = await import('./MidiEditorCursor.mjs');
 const { insertionBoundary } = await import('./MidiInsertionCursor.mjs');
 const { createMultiLayout } = await import('./MidiMultiLayout.mjs');
 const doc=parseMidiDocument(createThreeTrackFixture()), track=doc.tracks[1], history=createMidiHistory(doc);
 doc.tracks[0].events.push({id:doc.nextId++,tick:384,order:100,data:[255,88,4,3,2,24,8]});
 const state={midiDocument:doc,scoreTrack:track,insertionCursor:{...insertionBoundary(doc,track,2),tick:800},currentNotesData:[],multitrackLayout:createMultiLayout(doc,createMidiTrackVisibility(),track,700)};
 const cursor=createMidiEditorCursor(state,{selection:{state:{ids:new Set()}},clearNoteSelection(){},refreshNoteHighlights(){}});
 cursor.jumpInsertionCursor(false); assert.equal(state.insertionCursor.tick,672);
 cursor.jumpInsertionCursor(true); assert.equal(state.insertionCursor.tick,960);
 cursor.jumpInsertionCursor(true,true); assert.equal(state.insertionCursor.tick,1536);
 cursor.jumpInsertionCursor(false,true); assert.equal(state.insertionCursor.tick,0); assert.equal(history.dirty,false);
});

test('large multitrack scores mount only notes near the horizontal viewport', async () => {
 const { createMidiScoreSystems } = await import('./MidiScoreSystems.mjs');
 const chunk=bytes=>[77,84,114,107,bytes.length>>>24,bytes.length>>>16&255,bytes.length>>>8&255,bytes.length&255,...bytes];
 const build=channel=>{const bytes=[];for(let i=0;i<3000;i++)bytes.push(i?48:0,0x90|channel,60+i%7,80,48,0x80|channel,60+i%7,0);bytes.push(0,255,47,0);return chunk(bytes);};
 const doc=parseMidiDocument(Uint8Array.from([77,84,104,100,0,0,0,6,0,1,0,3,0,96,...build(0),...build(1),...build(2)]).buffer);
 const old=globalThis.document; globalThis.document={createElement:()=>({dataset:{},style:{},appendChild(){}})};
 const ctx={setFont(){},fillText(){},setFillStyle(){},beginPath(){},moveTo(){},lineTo(){},stroke(){}};
 class Renderer {static Backends={SVG:1};resize(){} getContext(){return ctx;}}
 class Stave {addClef(){return this;}setContext(){return this;}draw(){}getYForLine(n){return 35+n*10;}}
 class TickContext {addTickable(note){this.note=note;return this;}preFormat(){return this;}setX(x){this.note.x=x;return this;}}
 let drawn=0, rerenders=0;
 const make=()=>({setStave(){return this;},addToModifierContext(){},setContext(){return this;},drawWithStyle(){drawn++;},getAbsoluteX(){return this.x;},getBoundingBox(){return {x:this.x,y:40,w:10,h:10};}});
 try {
  const track=doc.tracks[0], area={clientWidth:640,clientHeight:400,scrollLeft:0}, rendererDiv={style:{},appendChild(){}};
  const state={midiDocument:doc,trackVisibility:createMidiTrackVisibility(),scoreTrack:track,scoreWidth:640,currentNotesData:doc.noteOrder.range(track,0,3000).map(note=>({note,midi:note.on.data[1],duration:'q'})),editorAreaDiv:area,rendererDiv,renderedNotes:[],renderedNoteXs:[],renderedNoteBoxes:[],mountedSystems:new Map()};
  const layout=renderMultiScore(state,make,()=> 'q',{Renderer,Stave,TickContext,ModifierContext:class {}});
  assert.ok(drawn<100,`mounted ${drawn} notes`); assert.ok(layout.width>200000);
  area.scrollLeft=layout.renderRight; createMidiScoreSystems(state,{renderSheetMusic:()=>rerenders++}).renderVisibleSystems(); assert.equal(rerenders,1);
 } finally {globalThis.document=old;}
});

test('score pointer drags the active staff note by a clef-relative step and supports undo', async () => {
 const { installMidiScorePointerHandlers } = await import('./MidiScorePointer.mjs');
 const { createMidiEditorSelection } = await import('./MidiEditorSelection.mjs');
 const { insertionBoundary } = await import('./MidiInsertionCursor.mjs');
 const doc=parseMidiDocument(createThreeTrackFixture()), track=doc.tracks[2], history=createMidiHistory(doc), note=doc.noteOrder.range(track,0,1)[0];
 const state={midiDocument:doc,midiHistory:history,scoreTrack:track,currentClef:'bass',multitrackLayout:{},currentNotesData:[{note,midi:note.on.data[1]}],renderedNoteBoxes:[{x:120,y:50,w:10,h:10}],mountedSystems:new Map([[0,{staffTop:35,staffBottom:75}]]),rendererDiv:{getBoundingClientRect:()=>({left:0,top:0})},midiRoot:{focus(){}},insertionCursor:insertionBoundary(doc,track,0),dragRenderFrame:null};
 const selection=createMidiEditorSelection({getDocument:()=>doc,getTrack:()=>track,getNotes:()=>state.currentNotesData,getCursor:()=>state.insertionCursor,setCursor:c=>state.insertionCursor=c});
 const noop=()=>{};let invalidated=0;
 const actions={midiCommandsActive:()=>true,mountedNoteIndices:function*(){yield 0;},clearNoteSelection:selection.clearNoteSelection,refreshNoteHighlights:noop,syncMIDIToolbarState:noop,placeInsertionCursor:()=>false,addIndexToSelection:selection.addIndexToSelection,selectRangeToIndex:selection.selectRangeToIndex,isIndexSelected:i=>selection.state.ids.has(state.currentNotesData[i]?.note.id),selectSingleIndex:selection.selectSingleIndex,updateSelectionType:selection.updateSelectionType,cursorSnapshotAt:rank=>insertionBoundary(doc,track,rank),previewNoteEntry:noop,getSelectedIndices:selection.getSelectedIndices,setSelectionFromIndices:selection.setSelectionFromIndices,indicesInsideRect:()=>[],updateInsertionCursor:noop,scheduleDragRender:noop,selectionSnapshot:selection.selectionSnapshot,syncMidiDirty:noop,reportMidiEditError:error=>{throw error;},invalidateNoteSystems:()=>invalidated++,selection};
 installMidiScorePointerHandlers(state,actions); const oldPitch=note.on.data[1], tick=note.on.tick;
 state.rendererDiv.onpointerdown({button:0,clientX:125,clientY:55}); state.rendererDiv.onpointermove({clientX:125,clientY:50}); state.rendererDiv.onpointerup();
 assert.equal(note.on.data[1],oldPitch+2); assert.equal(note.on.tick,tick); assert.equal(invalidated,1);
 history.undo(); assert.equal(note.on.data[1],oldPitch);
});

test('disposable arrangement composes on two staffs, preserves hidden playback, and reopens', async () => {
 const { createMidiEditorCursor } = await import('./MidiEditorCursor.mjs');
 const { createMidiEditorSelection } = await import('./MidiEditorSelection.mjs');
 const { createMidiEditorCommands } = await import('./MidiEditorCommands.mjs');
 const { insertionBoundary } = await import('./MidiInsertionCursor.mjs');
 const { createMultiLayout } = await import('./MidiMultiLayout.mjs');
 const { serializeMidiDocument } = await import('./MidiDocument.mjs');
 const { createMidiPlaybackTimeline } = await import('./MidiPlaybackTimeline.mjs');
 const { trackClef } = await import('./MidiClefs.mjs');
 const doc=parseMidiDocument(createThreeTrackFixture()), history=createMidiHistory(doc), visibility=createMidiTrackVisibility();
 const state={midiDocument:doc,midiHistory:history,trackVisibility:visibility,scoreTrack:doc.tracks[2],currentClef:'bass',playbackState:{status:'stopped'},mountedSystems:new Map([[0,{staffTop:35,staffBottom:75}]]),rendererDiv:{},statusDiv:{},renderedNoteBoxes:[]};
 const rebuild=()=>{const t=state.scoreTrack;state.currentNotesData=doc.noteOrder.range(t,0,doc.noteOrder.count(t)).map(note=>({note,midi:note.on.data[1],duration:'q'}));state.scoreLayout={systems:[{start:0,end:state.currentNotesData.length}]};state.multitrackLayout=createMultiLayout(doc,visibility,t,700);state.scoreWidth=state.multitrackLayout.width;};
 state.insertionCursor=insertionBoundary(doc,state.scoreTrack,0,2); rebuild();
 const selection=createMidiEditorSelection({getDocument:()=>doc,getTrack:()=>state.scoreTrack,getNotes:()=>state.currentNotesData,getCursor:()=>state.insertionCursor,setCursor:c=>state.insertionCursor=c});
 const noop=()=>{};
 const cursor=createMidiEditorCursor(state,{selection,clearNoteSelection:selection.clearNoteSelection,refreshNoteHighlights:noop,scrollNoteIntoView:noop,isActive:()=>false});
 const commands=createMidiEditorCommands(state,{selection,viewportAnchor:()=>null,noteIsVisible:()=>false,durationTicks:()=>96,selectionSnapshot:selection.selectionSnapshot,cursorSnapshotAt:cursor.cursorSnapshotAt,reportMidiEditError:error=>{throw error;},updateStructureView:rebuild,restoreSelection:selection.restoreSelection,refreshNoteHighlights:noop,scrollNoteIntoView:noop,syncMidiDirty:noop,syncMIDIToolbarState:noop,getSelectedIndices:selection.getSelectedIndices,stopPlayback:noop,incrementalBatchIsPractical:()=>false,rebuildScoreView:rebuild,renderSheetMusic:noop,restoreViewportAnchor:noop,updateDurationSystems:noop});
 assert.equal(cursor.placeInsertionCursor(state.multitrackLayout.xForTick(1536),45),true); commands.insertNote();
 const cello=doc.noteOrder.range(doc.tracks[2],4,1)[0]; assert.deepEqual([cello.on.tick,cello.on.data[1],cello.on.data[0]&15],[1536,53,2]);
 state.scoreTrack=doc.tracks[1];state.currentClef='alto';state.insertionCursor=insertionBoundary(doc,state.scoreTrack,0,1);selection.clearNoteSelection();rebuild();
 assert.equal(cursor.placeInsertionCursor(state.multitrackLayout.xForTick(768),45),true);commands.insertNote();
 const viola=doc.noteOrder.range(doc.tracks[1],2,1)[0];assert.deepEqual([viola.on.tick,viola.on.data[1],viola.on.data[0]&15],[768,64,1]);
 const audible=()=>createMidiPlaybackTimeline(doc).events.filter(item=>(item.event.data[0]&0xf0)===0x90 && item.event.data[2]>0).map(item=>[item.track,item.tick,item.event.data[1]]);
 const beforeHide=audible();history.setVisibility(doc.tracks[0],false);assert.deepEqual(audible(),beforeHide);
 history.setClef(doc.tracks[2],'tenor');history.setClef(doc.tracks[2],'bass');
 const reopened=parseMidiDocument(serializeMidiDocument(doc));assert.equal(visibility.isVisible(reopened.tracks[0]),false);
 assert.deepEqual(reopened.tracks.map(trackClef),['treble','alto','bass']);
 assert.ok(reopened.notes.some(n=>n.track.index===1&&n.on.tick===768&&n.on.data[1]===64));
 assert.ok(reopened.notes.some(n=>n.track.index===2&&n.on.tick===1536&&n.on.data[1]===53));
});

test('metadata-only tracks stay out of the score while empty musical tracks remain available', async () => {
 const { createMultiLayout } = await import('./MidiMultiLayout.mjs');
 const doc=parseMidiDocument(createThreeTrackFixture()), history=createMidiHistory(doc), visibility=createMidiTrackVisibility();
 const empty=history.addTrack(3), conductor=history.addTrack(4);
 for (const event of conductor.events) if (event.data[0] < 0xf0) event.deleted=true;
 let layout=createMultiLayout(doc,visibility,doc.tracks[0],700);
 assert.ok(layout.staves.some(staff=>staff.track===empty)); assert.ok(!layout.staves.some(staff=>staff.track===conductor));
 layout=createMultiLayout(doc,visibility,conductor,700); assert.ok(layout.staves.some(staff=>staff.track===conductor));
});

test('graphical horizontal drag changes playback time and undo restores the original event', async () => {
 const { installMidiScorePointerHandlers } = await import('./MidiScorePointer.mjs');
 const { createMidiEditorSelection } = await import('./MidiEditorSelection.mjs');
 const { insertionBoundary } = await import('./MidiInsertionCursor.mjs');
 const { createMidiPlaybackTimeline } = await import('./MidiPlaybackTimeline.mjs');
 const doc=parseMidiDocument(createThreeTrackFixture()), track=doc.tracks[0], history=createMidiHistory(doc), note=doc.noteOrder.range(track,0,1)[0], unrelated=doc.notes.find(n=>n.track===doc.tracks[1]);
 const state={midiDocument:doc,midiHistory:history,scoreTrack:track,currentClef:'treble',multitrackLayout:{pixelsPerTick:1},currentNotesData:[{note,midi:note.on.data[1]}],renderedNoteBoxes:[{x:120,y:50,w:10,h:10}],mountedSystems:new Map([[0,{staffTop:35,staffBottom:75}]]),rendererDiv:{getBoundingClientRect:()=>({left:0,top:0})},midiRoot:{focus(){}},insertionCursor:insertionBoundary(doc,track,0),dragRenderFrame:null};
 const selection=createMidiEditorSelection({getDocument:()=>doc,getTrack:()=>track,getNotes:()=>state.currentNotesData,getCursor:()=>state.insertionCursor,setCursor:c=>state.insertionCursor=c});
 const noop=()=>{}, actions={midiCommandsActive:()=>true,mountedNoteIndices:function*(){yield 0;},clearNoteSelection:selection.clearNoteSelection,refreshNoteHighlights:noop,syncMIDIToolbarState:noop,placeInsertionCursor:()=>false,addIndexToSelection:selection.addIndexToSelection,selectRangeToIndex:selection.selectRangeToIndex,isIndexSelected:i=>selection.state.ids.has(state.currentNotesData[i]?.note.id),selectSingleIndex:selection.selectSingleIndex,updateSelectionType:selection.updateSelectionType,cursorSnapshotAt:r=>insertionBoundary(doc,track,r),previewNoteEntry:noop,getSelectedIndices:selection.getSelectedIndices,setSelectionFromIndices:selection.setSelectionFromIndices,indicesInsideRect:()=>[],updateInsertionCursor:noop,scheduleDragRender:noop,selectionSnapshot:selection.selectionSnapshot,syncMidiDirty:noop,reportMidiEditError:e=>{throw e;},invalidateNoteSystems:noop,selection};
 const otherTick=unrelated.on.tick; installMidiScorePointerHandlers(state,actions);
 state.rendererDiv.onpointerdown({button:0,clientX:125,clientY:55}); state.rendererDiv.onpointermove({clientX:533,clientY:55}); state.rendererDiv.onpointerup();
 assert.equal(note.on.tick,408); assert.equal(note.off.tick,456); assert.equal(unrelated.on.tick,otherTick);
 assert.equal(createMidiPlaybackTimeline(doc).events.find(item=>item.event===note.on).tick,408);
 history.undo(); assert.equal(note.on.tick,0); assert.equal(createMidiPlaybackTimeline(doc).events.find(item=>item.event===note.on).tick,0);
 history.redo(); assert.equal(note.on.tick,408);
});

test('cross-track drag preserves track identities, intervals and history as a group', async () => {
 const { installMidiScorePointerHandlers }=await import('./MidiScorePointer.mjs'), { createMidiEditorSelection }=await import('./MidiEditorSelection.mjs'), { insertionBoundary }=await import('./MidiInsertionCursor.mjs');
 const doc=parseMidiDocument(createThreeTrackFixture()), track=doc.tracks[0], other=doc.tracks[1], history=createMidiHistory(doc), a=doc.noteOrder.range(track,0,1)[0], b=doc.noteOrder.range(other,0,1)[0];
 const state={midiDocument:doc,midiHistory:history,scoreTrack:track,trackVisibility:{isVisible:()=>true},currentClef:'treble',multitrackLayout:{pixelsPerTick:1},currentNotesData:[{note:a,midi:a.on.data[1]}],renderedNoteBoxes:[{x:120,y:50,w:10,h:10}],mountedSystems:new Map([[0,{staffTop:35,staffBottom:75}]]),rendererDiv:{getBoundingClientRect:()=>({left:0,top:0})},midiRoot:{focus(){}},insertionCursor:insertionBoundary(doc,track,0),dragRenderFrame:null};
 const selection=createMidiEditorSelection({getDocument:()=>doc,getTrack:()=>track,getNotes:()=>state.currentNotesData,getCursor:()=>state.insertionCursor,setCursor:c=>state.insertionCursor=c});selection.restoreSelection({ids:[a.id,b.id],primary:a.id,anchor:a.id});
 const noop=()=>{},actions={midiCommandsActive:()=>true,mountedNoteIndices:function*(){yield 0;},clearNoteSelection:selection.clearNoteSelection,refreshNoteHighlights:noop,syncMIDIToolbarState:noop,placeInsertionCursor:()=>false,addIndexToSelection:selection.addIndexToSelection,selectRangeToIndex:selection.selectRangeToIndex,isIndexSelected:i=>selection.state.ids.has(state.currentNotesData[i]?.note.id),selectSingleIndex:selection.selectSingleIndex,updateSelectionType:selection.updateSelectionType,cursorSnapshotAt:r=>insertionBoundary(doc,track,r),previewNoteEntry:noop,getSelectedIndices:selection.getSelectedIndices,setSelectionFromIndices:selection.setSelectionFromIndices,indicesInsideRect:()=>[],updateInsertionCursor:noop,scheduleDragRender:noop,selectionSnapshot:selection.selectionSnapshot,syncMidiDirty:noop,reportMidiEditError:e=>{throw e;},invalidateNoteSystems:noop,selection};
 const original=[a,b].map(n=>[n.on.tick,n.off.tick,n.on.data[1],n.track]); installMidiScorePointerHandlers(state,actions);
 state.rendererDiv.onpointerdown({button:0,clientX:125,clientY:55}); state.rendererDiv.onpointermove({clientX:149,clientY:50}); state.rendererDiv.onpointerup();
 assert.deepEqual([a,b].map(n=>n.on.tick),[24,24]);assert.equal(a.on.data[1]-original[0][2],b.on.data[1]-original[1][2]);assert.equal(a.track,track);assert.equal(b.track,other);
 history.undo();assert.deepEqual([a,b].map(n=>[n.on.tick,n.off.tick,n.on.data[1],n.track]),original);history.redo();assert.equal(b.on.tick,24);
});
