// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMultiRenderer.test.mjs
// These tests exercise the production multistaff renderer, shared time layout, visibility, and staff pointer routing using a disposable three-track MIDI composition. A small VexFlow surface records actual renderer calls without requiring a browser process.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createThreeTrackFixture } from './MidiMultiFixture.mjs';
import { parseMidiDocument } from './MidiDocument.mjs';
import { createMidiTrackVisibility } from './MidiTrackVisibility.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { renderMultiScore } from './MidiMultiRenderer.mjs';
import { staffAtY, measureMarks } from './MidiMultiLayout.mjs';
import { installMultiPointer } from './MidiMultiPointer.mjs';
import { prepareRestChange } from './MidiRests.mjs';

test('production multistaff renderer exposes authored rest hit targets on their own track', () => {
 const old=globalThis.document, ctx={setFont(){},fillText(){},setFillStyle(){},beginPath(){},moveTo(){},lineTo(){},stroke(){}};
 globalThis.document={createElement:()=>({dataset:{},style:{},appendChild(){}})};
 class Renderer { static Backends={SVG:1}; resize(){} getContext(){return ctx;} }
 class Stave { addClef(){return this;} setContext(){return this;} draw(){} getYForLine(n){return 35+n*10;} }
 class TickContext { addTickable(){return this;} preFormat(){return this;} setX(){return this;} }
 const vf={Renderer,Stave,TickContext,ModifierContext:class {}};
 try {
  const doc=parseMidiDocument(createThreeTrackFixture()), track=doc.tracks[2], history=createMidiHistory(doc);
  const end=track.endEvent.tick, change=prepareRestChange(doc,[{track,tick:end,duration:'8d'}]); history.trackChange(change);
  const state={midiDocument:doc,trackVisibility:createMidiTrackVisibility(),scoreTrack:track,scoreWidth:1200,currentNotesData:doc.noteOrder.range(track,0,doc.noteOrder.count(track)).map(note=>({note,midi:note.on.data[1],duration:'q'})),rendererDiv:{style:{},appendChild(){}},renderedNotes:[],renderedNoteXs:[],renderedNoteBoxes:[],renderedRestHitBoxes:[],renderedAllHitBoxes:[],mountedSystems:new Map()};
  const make=()=>({setStave(){return this;},addToModifierContext(){},setContext(){return this;},drawWithStyle(){},getAbsoluteX(){return 0;},getBoundingBox(){return {x:200,y:50,w:12,h:12};}});
  renderMultiScore(state,make,()=> 'q',vf,make);
  assert.equal(state.renderedRestHitBoxes[0].rest,change.rests[0]);
  assert.ok(state.renderedAllHitBoxes.some(item=>item.id===change.rests[0].id));
 } finally { globalThis.document=old; }
});

test('production renderer creates three clef-specific staves sharing tick positions', () => {
 const old=globalThis.document, hosts=[], text=[], drawn=[];
 globalThis.document={createElement:()=>({dataset:{},style:{},appendChild(){}})};
 const ctx={setFont(){},fillText(s){text.push(s);},setFillStyle(){},beginPath(){},moveTo(){},lineTo(){},stroke(){}};
 class Renderer { static Backends={SVG:1}; constructor(host){hosts.push(host);} resize(){} getContext(){return ctx;} }
 class Stave { addClef(clef){this.clef=clef;return this;} setContext(){return this;} draw(){} getYForLine(n){return 35+n*10;} getNoteStartX(){return 30;} }
 class TickContext { addTickable(note){this.note=note;return this;} preFormat(){return this;} setX(x){this.note.x=x+30;return this;} }
 const vf={Renderer,Stave,TickContext,ModifierContext:class {}};
 try {
  const doc=parseMidiDocument(createThreeTrackFixture()), visibility=createMidiTrackVisibility(), active=doc.tracks[2];
  const currentNotesData=doc.noteOrder.range(active,0,doc.noteOrder.count(active)).map(note=>({note,midi:note.on.data[1],duration:'q'}));
  const state={midiDocument:doc,trackVisibility:visibility,scoreTrack:active,scoreWidth:700,currentNotesData,rendererDiv:{style:{},appendChild(){}},renderedNotes:[],renderedNoteXs:[],renderedNoteBoxes:[],mountedSystems:new Map()};
  const make=(entry,index,clef)=>({setStave(){return this;},addToModifierContext(){},setContext(){return this;},drawWithStyle(){drawn.push({track:entry.note.track.index,tick:entry.note.on.tick,x:this.x,clef});},getAbsoluteX(){return this.x;},getBoundingBox(){return {x:this.x,y:40,w:10,h:10};}});
  let layout=renderMultiScore(state,make,()=> 'q',vf);
  assert.equal(hosts.length,3); assert.deepEqual(layout.staves.map(s=>s.label),['Violin','Viola','Cello']);
  assert.deepEqual(layout.staves.map(s=>s.clef),['treble','alto','bass']);
  assert.deepEqual(drawn.filter(n=>n.tick===384).map(n=>n.x),[layout.xForTick(384),layout.xForTick(384),layout.xForTick(384)]);
  assert.ok(text.includes('Cello')); assert.equal(staffAtY(layout,layout.staves[2].top+40).track,active);
  assert.deepEqual(measureMarks(doc,1536).map(m=>m.tick),[0,384,768,1152]);
  createMidiHistory(doc).setVisibility(doc.tracks[0],false); hosts.length=0; layout=renderMultiScore(state,make,()=> 'q',vf);
  assert.equal(hosts.length,2); assert.deepEqual(layout.staves.map(s=>s.label),['Viola','Cello']);
  assert.equal(layout.xForTick(384),drawn.find(n=>n.tick===384).x);
 } finally { globalThis.document=old; }
});

test('pointer selects staff owner and sends active staff coordinates to existing handler', () => {
 const a={}, b={}, calls=[];
 const host={getBoundingClientRect:()=>({top:100}),onpointerdown:e=>calls.push([e.clientY,e.button]),onpointermove(){}};
 const state={rendererDiv:host,scoreTrack:a,multitrackLayout:{staves:[{track:a,top:0},{track:b,top:180}]}};
 installMultiPointer(state,track=>{state.scoreTrack=track;});
 host.onpointerdown({clientX:100,clientY:320,button:0});
 assert.equal(state.scoreTrack,b); assert.deepEqual(calls,[[140,0]]);
});

test('staff geometry selects clef-relative pitch and exact track in an empty interval', async () => {
 const { createMidiEditorCursor } = await import('./MidiEditorCursor.mjs');
 const { insertionBoundary, cursorInsertion } = await import('./MidiInsertionCursor.mjs');
 const { createMidiHistory } = await import('./MidiHistory.mjs');
 const { createMultiLayout } = await import('./MidiMultiLayout.mjs');
 const doc=parseMidiDocument(createThreeTrackFixture()), visibility=createMidiTrackVisibility(), history=createMidiHistory(doc);
 for (const [index, clef, expected, tick] of [[0,'treble',74,288],[1,'alto',64,768],[2,'bass',53,1536],[2,'tenor',60,1560]]) {
  const track=doc.tracks[index], layout=createMultiLayout(doc,visibility,track,700);
  const state={midiDocument:doc,scoreTrack:track,trackVisibility:visibility,currentClef:clef,multitrackLayout:layout,
   insertionCursor:insertionBoundary(doc,track,0,index),mountedSystems:new Map([[0,{staffTop:35,staffBottom:75}]]),
   scoreLayout:{systems:[{start:0,end:doc.noteOrder.count(track)}]},scoreWidth:layout.width,renderedNoteBoxes:[]};
  const selection={state:{ids:new Set()}};
  const cursor=createMidiEditorCursor(state,{selection,clearNoteSelection(){},refreshNoteHighlights(){}});
  assert.equal(cursor.placeInsertionCursor(layout.xForTick(tick),45),true); assert.equal(state.insertionPitch,expected);
  const {reference,location}=cursorInsertion(doc,state.insertionCursor);
  const note=history.insert(reference,state.insertionPitch,24,null,location);
  assert.equal(note.track,track); assert.equal(note.on.tick,tick); assert.equal(note.on.data[1],expected); assert.equal(note.on.data[0]&15,index);
 }
});

test('real VexFlow note geometry uses the exact shared tick positions', async () => {
 const { VexFlow } = await import('/lib/vexflow/build/esm/entry/vexflow.js');
 const { midiToVexKey } = await import('./MidiEditorHelpers.mjs');
 const old=globalThis.document, oldWarn=console.warn;
 const group={setAttribute(){},appendChild(){},style:{},classList:{add(){}}};
 const ctx=new Proxy({}, {get(_,key) { if (key==='measureText') return ()=>({width:10,actualBoundingBoxAscent:8,actualBoundingBoxDescent:2,fontBoundingBoxAscent:8,fontBoundingBoxDescent:2}); if (key==='openGroup') return ()=>group; if (key==='getFont') return ()=>({family:'Arial',size:10,weight:'normal',style:'normal'}); return ()=>ctx; }});
 class Renderer { static Backends={SVG:1}; resize(){} getContext(){return ctx;} }
 globalThis.document={createElement:tag=>tag==='canvas' ? {getContext:()=>({measureText:()=>({width:10,actualBoundingBoxAscent:8,actualBoundingBoxDescent:2,fontBoundingBoxAscent:8,fontBoundingBoxDescent:2})})} : ({dataset:{},style:{},appendChild(){}})};
 console.warn=()=>{};
 try {
  const doc=parseMidiDocument(createThreeTrackFixture()), track=doc.tracks[2];
  const state={midiDocument:doc,trackVisibility:createMidiTrackVisibility(),scoreTrack:track,scoreWidth:700,currentNotesData:doc.noteOrder.range(track,0,4).map(note=>({note,midi:note.on.data[1],duration:'q'})),rendererDiv:{style:{},appendChild(){}},renderedNotes:[],renderedNoteXs:[],renderedNoteBoxes:[],mountedSystems:new Map()};
  const make=(entry,index,clef)=>new VexFlow.StaveNote({clef,keys:[midiToVexKey(entry.midi)],duration:entry.duration});
  const vf={Renderer,Stave:VexFlow.Stave,ModifierContext:VexFlow.ModifierContext,TickContext:VexFlow.TickContext};
  const layout=renderMultiScore(state,make,()=> 'q',vf);
  for (let i=0;i<state.currentNotesData.length;i++) assert.equal(state.renderedNotes[i].getAbsoluteX(),layout.xForTick(state.currentNotesData[i].note.on.tick));
 } finally { globalThis.document=old; console.warn=oldWarn; }
});

test('visibility does not change playback timeline and deletion updates only its track', async () => {
 const { createMidiPlaybackTimeline } = await import('./MidiPlaybackTimeline.mjs');
 const { createMidiHistory } = await import('./MidiHistory.mjs');
 const doc=parseMidiDocument(createThreeTrackFixture()), visibility=createMidiTrackVisibility();
 const events=()=>createMidiPlaybackTimeline(doc).events.filter(item=>(item.event.data[0]&0xf0)===0x90 && item.event.data[2]>0).map(item=>[item.track,item.tick,item.event.data[1]]);
 const before=events(); assert.deepEqual([...new Set(before.map(item=>item[0]))],[0,1,2]);
 createMidiHistory(doc).setVisibility(doc.tracks[0],false); assert.deepEqual(events(),before);
 const note=doc.noteOrder.range(doc.tracks[2],0,1)[0], history=createMidiHistory(doc);
 history.edit([{note,delete:true}]); const after=events(); assert.equal(after.length,before.length-1);
 assert.deepEqual(after.filter(item=>item[0]!==2),before.filter(item=>item[0]!==2));
 history.undo(); assert.deepEqual(events(),before);
});

test('score controller mounts the production multistaff path and updates visible tracks', async () => {
 const { VexFlow } = await import('/lib/vexflow/build/esm/entry/vexflow.js');
 const { createMidiScoreController } = await import('./MidiScoreController.mjs');
 const oldDoc=globalThis.document, oldWindow=globalThis.window, OldRenderer=VexFlow.Renderer, oldWarn=console.warn;
 const group={setAttribute(){},appendChild(){},style:{},classList:{add(){}}};
 const ctx=new Proxy({}, {get(_,key) { if(key==='measureText')return ()=>({width:10,actualBoundingBoxAscent:8,actualBoundingBoxDescent:2,fontBoundingBoxAscent:8,fontBoundingBoxDescent:2}); if(key==='openGroup')return ()=>group; if(key==='getFont')return ()=>({family:'Arial',size:10,weight:'normal',style:'normal'}); return ()=>ctx; }});
 class Renderer { static Backends={SVG:1}; resize(){} getContext(){return ctx;} }
 globalThis.document={getElementById:()=>group,createElement:tag=>tag==='canvas'?{getContext:()=>({measureText:()=>({width:10,actualBoundingBoxAscent:8,actualBoundingBoxDescent:2,fontBoundingBoxAscent:8,fontBoundingBoxDescent:2})})}:{dataset:{},style:{},appendChild(){}}};
 globalThis.window={}; VexFlow.Renderer=Renderer; console.warn=()=>{};
 try {
  const doc=parseMidiDocument(createThreeTrackFixture()), track=doc.tracks[2], children=[];
  const root={clientWidth:700,focus(){}};
  const area={clientWidth:700,scrollLeft:0};
  const style=new Proxy({}, {set(target,key,value){if(key==='width'&&value==='100%')area.scrollLeft=0;target[key]=value;return true;}});
  const renderer={parentElement:{clientWidth:700},style,appendChild(el){children.push(el);},getBoundingClientRect(){return {left:0,top:0};},set innerHTML(value){children.length=0;}};
  const state={midiDocument:doc,midiRoot:root,rendererDiv:renderer,editorAreaDiv:area,trackVisibility:createMidiTrackVisibility(),scoreTrack:track,currentClef:'bass',currentNotesData:doc.noteOrder.range(track,0,4).map(note=>({note,midi:note.on.data[1],duration:'q'})),playbackState:{status:'stopped'},playbackNoteIds:new Set(),systemScrollFrame:null,scoreLayout:null,statusDiv:{}};
  const controller=createMidiScoreController(state,{getSelection:()=>({state:{ids:new Set()}}),updateInsertionCursor(){},renderVisibleSystems(){},scoreProfileStart:()=>null,scoreProfileEnd(){},getPointerActions:()=>({midiCommandsActive:()=>true}),notationDuration:()=> 'q',selectMidiTrack(){}});
  controller.renderSheetMusic(); assert.equal(state.statusDiv.innerHTML,undefined); assert.ok(state.renderedNoteBoxes[0]); assert.equal(children.length,3); assert.equal(state.multitrackLayout.staves.length,3); assert.equal(typeof renderer.onpointerdown,'function');
  assert.deepEqual(children.map(host=>host.dataset.midiStaffTrack),['0','1','2']);
  area.scrollLeft=900;controller.renderSheetMusic();assert.equal(area.scrollLeft,900);assert.equal(state.multitrackLayout.renderLeft,200);
  createMidiHistory(doc).setVisibility(doc.tracks[0],false); controller.renderSheetMusic(); assert.equal(children.length,2); assert.deepEqual(children.map(host=>host.dataset.midiStaffTrack),['1','2']);
 } finally {globalThis.document=oldDoc;globalThis.window=oldWindow;VexFlow.Renderer=OldRenderer;console.warn=oldWarn;}
});


test('multistaff marquee uses active staff offset for its visible overlay', () => {
 const track={}, el={style:{}};
 const host={getBoundingClientRect:()=>({top:0}),onpointerdown(){state.marqueeState={el};},onpointermove(){}};
 const state={rendererDiv:host,scoreTrack:track,multitrackLayout:{staves:[{track,top:180}]}};
 installMultiPointer(state,()=>{});host.onpointerdown({button:0,clientX:120,clientY:230});
 assert.equal(el.style.transform,'translateY(180px)');
});

test('single-track editor defaults to shared timeline and retains optional wrapped view', async () => {
 const { createEmptyMidiDocument } = await import('./MidiDocument.mjs');
 const { createMidiScoreController } = await import('./MidiScoreController.mjs');
 const { VexFlow } = await import('/lib/vexflow/build/esm/entry/vexflow.js');
 const oldDoc=globalThis.document, oldWindow=globalThis.window, OldRenderer=VexFlow.Renderer, oldWarn=console.warn;
 const group={setAttribute(){},appendChild(){},style:{},classList:{add(){}}};
 const ctx=new Proxy({}, {get(_,key){if(key==='measureText')return ()=>({width:10,actualBoundingBoxAscent:8,actualBoundingBoxDescent:2,fontBoundingBoxAscent:8,fontBoundingBoxDescent:2});if(key==='openGroup')return ()=>group;if(key==='getFont')return ()=>({family:'Arial',size:10,weight:'normal',style:'normal'});return ()=>ctx;}});
 class Renderer {static Backends={SVG:1};resize(){}getContext(){return ctx;}}
 globalThis.document={getElementById:()=>group,createElement:tag=>tag==='canvas'?{getContext:()=>({measureText:()=>({width:10,actualBoundingBoxAscent:8,actualBoundingBoxDescent:2,fontBoundingBoxAscent:8,fontBoundingBoxDescent:2})})}:{dataset:{},style:{},appendChild(){}}};globalThis.window={};VexFlow.Renderer=Renderer;console.warn=()=>{};
 try {
  const doc=createEmptyMidiDocument(), track=doc.tracks[0], renderer={parentElement:{clientWidth:700},style:{},appendChild(){},set innerHTML(value){},getBoundingClientRect(){return {left:0,top:0};}};
  const state={midiDocument:doc,midiRoot:{clientWidth:700,focus(){}},rendererDiv:renderer,trackVisibility:createMidiTrackVisibility(),scoreTrack:track,currentClef:'treble',currentNotesData:[],playbackState:{status:'stopped'},playbackNoteIds:new Set(),systemScrollFrame:null,scoreLayout:null,statusDiv:{}};
  let wrapped=0;const controller=createMidiScoreController(state,{getSelection:()=>({state:{ids:new Set()}}),updateInsertionCursor(){},renderVisibleSystems(){wrapped++;},scoreProfileStart:()=>null,scoreProfileEnd(){},getPointerActions:()=>({midiCommandsActive:()=>true}),notationDuration:()=> 'q',selectMidiTrack(){}});
  controller.renderSheetMusic();assert.equal(state.multitrackLayout.staves.length,1);assert.equal(state.statusDiv.innerHTML,undefined);
  state.scorePresentation='wrapped';controller.renderSheetMusic();assert.equal(state.multitrackLayout,null);assert.equal(wrapped,1);
 } finally {globalThis.document=oldDoc;globalThis.window=oldWindow;VexFlow.Renderer=OldRenderer;console.warn=oldWarn;}
});

test('modifier staff switch carries existing selected identities into the new staff', () => {
 const a={}, b={}, calls=[]; let selected={ids:[7],primary:7,anchor:7};
 const host={getBoundingClientRect:()=>({top:0}),onpointerdown:e=>calls.push([e.clientY,e.ctrlKey]),onpointermove(){}};
 const state={rendererDiv:host,scoreTrack:a,multitrackLayout:{staves:[{track:a,top:0},{track:b,top:180}]}};
 const actions={selectionSnapshot:()=>({...selected,ids:[...selected.ids]}),restoreSelection:value=>{selected=value;}};
 installMultiPointer(state,track=>{state.scoreTrack=track;selected={ids:[],primary:null,anchor:null};},()=>true,actions);
 host.onpointerdown({clientX:120,clientY:220,button:0,ctrlKey:true});
 assert.equal(state.scoreTrack,b); assert.deepEqual(selected.ids,[7]); assert.deepEqual(calls,[[40,true]]);
});

test('staff-spanning marquee retains source identities from all visible staffs', () => {
 const track={}, el={style:{}}, host={getBoundingClientRect:()=>({left:0,top:0}),onpointerdown(){state.marqueeState={el,startX:100,startY:20};},onpointermove(){}};
 const state={rendererDiv:host,scoreTrack:track,multitrackLayout:{staves:[{track,top:0}]},renderedAllHitBoxes:[{id:1,box:{x:115,y:40,w:10,h:10}},{id:2,box:{x:130,y:220,w:10,h:10}}]};
 let selected;const actions={selectionSnapshot:()=>({cursor:{tick:0}}),restoreSelection:value=>{selected=value;},refreshNoteHighlights(){}};
 installMultiPointer(state,()=>{},()=>true,actions);host.onpointerdown({button:0,clientX:100,clientY:20});host.onpointermove({clientX:160,clientY:250});
 assert.deepEqual(selected.ids,[1,2]);assert.equal(selected.anchor,1);
});
