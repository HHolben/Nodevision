// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMultiInteraction.test.mjs
// This test drives a staff click through the production score controller, pointer router, caret, and note transaction. It uses the original multitrack fixture and real VexFlow geometry with a minimal drawing context.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VexFlow } from '/lib/vexflow/build/esm/entry/vexflow.js';
import { createThreeTrackFixture } from './MidiMultiFixture.mjs';
import { parseMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { createMidiTrackVisibility } from './MidiTrackVisibility.mjs';
import { createMidiEditorSelection } from './MidiEditorSelection.mjs';
import { createMidiEditorCursor } from './MidiEditorCursor.mjs';
import { createMidiEditorCommands } from './MidiEditorCommands.mjs';
import { createMidiScoreController } from './MidiScoreController.mjs';
import { insertionBoundary } from './MidiInsertionCursor.mjs';
import { resolvedClef } from './MidiClefs.mjs';

test('clicking the viola staff selects its track and inserts its clef-relative pitch', () => {
 const oldDoc=globalThis.document, oldWindow=globalThis.window, OldRenderer=VexFlow.Renderer, oldWarn=console.warn;
 const group={setAttribute(){},appendChild(){},style:{},classList:{add(){}}};
 const ctx=new Proxy({}, {get(_,key){if(key==='measureText')return ()=>({width:10,actualBoundingBoxAscent:8,actualBoundingBoxDescent:2,fontBoundingBoxAscent:8,fontBoundingBoxDescent:2});if(key==='openGroup')return ()=>group;if(key==='getFont')return ()=>({family:'Arial',size:10,weight:'normal',style:'normal'});return ()=>ctx;}});
 class Renderer {static Backends={SVG:1};resize(){}getContext(){return ctx;}}
 globalThis.document={getElementById:()=>group,createElement:tag=>tag==='canvas'?{getContext:()=>({measureText:()=>({width:10,actualBoundingBoxAscent:8,actualBoundingBoxDescent:2,fontBoundingBoxAscent:8,fontBoundingBoxDescent:2})})}:{dataset:{},style:{},appendChild(){},remove(){}}};
 globalThis.window={}; VexFlow.Renderer=Renderer; console.warn=()=>{};
 try {
  const doc=parseMidiDocument(createThreeTrackFixture()), history=createMidiHistory(doc), visibility=createMidiTrackVisibility();
  const host={parentElement:{clientWidth:700},style:{},appendChild(){},getBoundingClientRect(){return {left:0,top:0};},set innerHTML(value){}};
  const state={midiDocument:doc,midiHistory:history,trackVisibility:visibility,scoreTrack:doc.tracks[0],currentClef:'treble',rendererDiv:host,midiRoot:{clientWidth:700,focus(){}},systemScrollFrame:null,dragRenderFrame:null,scoreLayout:null,playbackState:{status:'stopped'},playbackNoteIds:new Set(),statusDiv:{},insertionPitch:60};
  const rebuild=()=>{const track=state.scoreTrack;state.currentNotesData=doc.noteOrder.range(track,0,doc.noteOrder.count(track)).map(note=>({note,midi:note.on.data[1],duration:'q'}));state.scoreLayout=null;};
  state.insertionCursor=insertionBoundary(doc,state.scoreTrack,0,0); rebuild();
  const selection=createMidiEditorSelection({getDocument:()=>doc,getTrack:()=>state.scoreTrack,getNotes:()=>state.currentNotesData,getCursor:()=>state.insertionCursor,setCursor:c=>state.insertionCursor=c});
  const noop=()=>{}; let controller;
  const cursor=createMidiEditorCursor(state,{selection,clearNoteSelection:selection.clearNoteSelection,refreshNoteHighlights:noop,scrollNoteIntoView:noop,isActive:()=>false});
  const pointerActions={midiCommandsActive:()=>true,mountedNoteIndices:()=>controller.mountedNoteIndices(),clearNoteSelection:selection.clearNoteSelection,refreshNoteHighlights:noop,syncMIDIToolbarState:noop,placeInsertionCursor:cursor.placeInsertionCursor,addIndexToSelection:selection.addIndexToSelection,selectRangeToIndex:selection.selectRangeToIndex,isIndexSelected:()=>false,selectSingleIndex:selection.selectSingleIndex,updateSelectionType:selection.updateSelectionType,cursorSnapshotAt:cursor.cursorSnapshotAt,previewNoteEntry:noop,getSelectedIndices:selection.getSelectedIndices,setSelectionFromIndices:selection.setSelectionFromIndices,indicesInsideRect:()=>[],updateInsertionCursor:noop,scheduleDragRender:noop,selectionSnapshot:selection.selectionSnapshot,syncMidiDirty:noop,reportMidiEditError:error=>{throw error;},invalidateNoteSystems:noop,selection};
  controller=createMidiScoreController(state,{getSelection:()=>selection,updateInsertionCursor:noop,renderVisibleSystems:noop,scoreProfileStart:()=>null,scoreProfileEnd:noop,getPointerActions:()=>pointerActions,notationDuration:()=> 'q',selectMidiTrack:track=>{state.scoreTrack=track;state.currentClef=resolvedClef(track);state.insertionCursor=insertionBoundary(doc,track,0,track.index);selection.clearNoteSelection();rebuild();controller.renderSheetMusic();}});
  controller.renderSheetMusic(); assert.ok(state.renderedNoteBoxes[0]); const viola=state.multitrackLayout.staves[1], x=state.multitrackLayout.xForTick(768);
  host.onpointerdown({button:0,clientX:x,clientY:viola.top+viola.staffBottom-30});
  assert.equal(state.scoreTrack,doc.tracks[1]);assert.equal(state.insertionCursor.tick,768);assert.equal(state.insertionPitch,64);
  const commands=createMidiEditorCommands(state,{selection,viewportAnchor:()=>null,noteIsVisible:()=>false,durationTicks:value=>value==='8'?48:96,selectionSnapshot:selection.selectionSnapshot,cursorSnapshotAt:cursor.cursorSnapshotAt,reportMidiEditError:error=>{throw error;},updateStructureView:rebuild,rebuildScoreView:rebuild,renderSheetMusic:controller.renderSheetMusic,restoreSelection:selection.restoreSelection,refreshNoteHighlights:noop,scrollNoteIntoView:noop,syncMidiDirty:noop,syncMIDIToolbarState:noop,getSelectedIndices:selection.getSelectedIndices});
  commands.insertNote(); const inserted=doc.noteOrder.range(doc.tracks[1],2,1)[0];
  assert.deepEqual([inserted.on.tick,inserted.on.data[1],inserted.on.data[0]&15],[768,64,1]);
  controller.renderSheetMusic(); const selectedStaff=state.multitrackLayout.staves[1], box=state.renderedNoteBoxes[2]; assert.ok(box);
  host.onpointerdown({button:0,clientX:box.x+1,clientY:selectedStaff.top+box.y+Math.min(5,box.h/2)});
  assert.deepEqual(selection.getSelectedIndices(),[2]);
  const inferred=state.renderedRestHitBoxes.find(item=>item.rest.inferred && item.rest.ticks>=48 && item.rest.duration!=='8');
  assert.ok(inferred); host.onpointerdown({button:0,clientX:inferred.box.x+inferred.box.w/2,clientY:selectedStaff.top+inferred.box.y+inferred.box.h/2});
  assert.equal(selection.state.type,'rest'); assert.equal(doc.rests.length,0);
  commands.setSelectedDuration('8'); assert.ok(doc.rests.some(rest=>!rest.deleted && rest.duration==='8'));
 } finally {globalThis.document=oldDoc;globalThis.window=oldWindow;VexFlow.Renderer=OldRenderer;console.warn=oldWarn;}
});
