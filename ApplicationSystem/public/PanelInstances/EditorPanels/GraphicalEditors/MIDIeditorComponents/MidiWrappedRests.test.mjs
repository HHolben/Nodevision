// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiWrappedRests.test.mjs
// These tests exercise the wrapped score's production rest construction and caret boundaries with the existing virtualized score system and real VexFlow notation objects. They confirm that inferred and authored rests share the active track's selection geometry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VexFlow } from '/lib/vexflow/build/esm/entry/vexflow.js';
import { parseMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { prepareRestChange } from './MidiRests.mjs';
import { createScoreLayout } from './MidiScoreLayout.mjs';
import { createMidiScoreSystems } from './MidiScoreSystems.mjs';
import { wrappedCaretBoundaries } from './MidiWrappedRests.mjs';

test('wrapped score mounts selectable authored and inferred rests beside notes',()=>{
 const oldDoc=globalThis.document,OldRenderer=VexFlow.Renderer,oldWarn=console.warn;
 const svg={setAttribute(){},appendChild(){},style:{},classList:{add(){}}};
 const ctx=new Proxy({}, {get(_,key){if(key==='measureText')return ()=>({width:10,actualBoundingBoxAscent:8,actualBoundingBoxDescent:2,fontBoundingBoxAscent:8,fontBoundingBoxDescent:2});if(key==='openGroup')return ()=>svg;if(key==='getFont')return ()=>({family:'Arial',size:10,weight:'normal',style:'normal'});return ()=>ctx;}});
 globalThis.document={getElementById:()=>svg,createElement:tag=>tag==='canvas'?{getContext:()=>({measureText:()=>({width:10,actualBoundingBoxAscent:8,actualBoundingBoxDescent:2,fontBoundingBoxAscent:8,fontBoundingBoxDescent:2})})}:{style:{},appendChild(){},remove(){},querySelectorAll(){return [];}}};
 VexFlow.Renderer=class {static Backends={SVG:1};resize(){}getContext(){return ctx;}}; console.warn=()=>{};
 try {
  const events=[0,144,60,90,96,128,60,0,96,144,62,90,96,128,62,0,0,255,47,0];
  const doc=parseMidiDocument(Uint8Array.from([77,84,104,100,0,0,0,6,0,0,0,1,0,96,77,84,114,107,0,0,0,events.length,...events]).buffer),track=doc.tracks[0];
  const history=createMidiHistory(doc); history.trackChange(prepareRestChange(doc,[{track,tick:96,duration:'8'}]));
  const currentNotesData=doc.notes.map(note=>({note,midi:note.on.data[1],duration:'q'}));
  const state={midiDocument:doc,scoreTrack:track,currentNotesData,currentClef:'treble',scoreLayout:createScoreLayout(currentNotesData,500),scoreWidth:600,scoreStaveWidth:570,scoreFormatWidth:500,rendererDiv:{appendChild(){},offsetTop:0},editorAreaDiv:{scrollTop:0,clientHeight:500},mountedSystems:new Map(),renderedNotes:[],renderedNoteXs:[],renderedNoteBoxes:[],renderedRestHitBoxes:[],playbackState:{activeIndex:-1}};
  const make=entry=>new VexFlow.StaveNote({clef:'treble',keys:[entry.rest?'b/4':'c/4'],duration:entry.duration+(entry.rest?'r':'')});
  const noop=()=>{}, systems=createMidiScoreSystems(state,{scoreProfileStart:()=>null,scoreProfileEnd:noop,makeVexNote:make,updatePlaybackHighlight:noop,updateInsertionCursor:noop});
  systems.renderVisibleSystems();
  assert.ok(state.renderedRestHitBoxes.some(item=>item.rest.event && item.rest.tick===96));
  assert.ok(state.renderedRestHitBoxes.some(item=>item.rest.inferred && item.rest.tick===144));
  assert.ok(wrappedCaretBoundaries(state,0).some(item=>item.tick===96));
 } finally {globalThis.document=oldDoc;VexFlow.Renderer=OldRenderer;console.warn=oldWarn;}
});
