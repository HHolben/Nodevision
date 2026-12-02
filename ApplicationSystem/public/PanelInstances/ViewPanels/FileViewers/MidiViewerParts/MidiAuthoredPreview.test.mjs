// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/MidiViewerParts/MidiAuthoredPreview.test.mjs
// These tests exercise the standalone viewer's authored-rest path through the shared publication renderer with real VexFlow notation objects and a disposable drawing surface. They verify independent clefs, dotted rests, rest-only tracks, and playback cursor updates.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VexFlow } from '/lib/vexflow/build/esm/entry/vexflow.js';
import { renderSheet } from './MidiStaffPreview.mjs';
import { viewerNotation } from './MidiViewerClefs.mjs';
import { createEmptyMidiDocument, parseMidiDocument, serializeMidiDocument } from '../../../EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.mjs';
import { createMidiHistory } from '../../../EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiHistory.mjs';
import { prepareRestChange } from '../../../EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiRests.mjs';
import { createThreeTrackFixture, createCelloStudyFixture } from '../../../EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMultiFixture.mjs';
import { createPublishedLayout } from '../../../EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiPublishedLayout.mjs';

test('viewer uses the publication score for authored rests and track clefs',()=>{
 const oldDoc=globalThis.document, OldRenderer=VexFlow.Renderer, OldNote=VexFlow.StaveNote, oldWarn=console.warn, notes=[];
 const svg={setAttribute(){},appendChild(){},style:{},classList:{add(){}}};
 const ctx=new Proxy({}, {get(_,key){if(key==='measureText')return ()=>({width:10,actualBoundingBoxAscent:8,actualBoundingBoxDescent:2,fontBoundingBoxAscent:8,fontBoundingBoxDescent:2});if(key==='openGroup')return ()=>svg;if(key==='getFont')return ()=>({family:'Arial',size:10,weight:'normal',style:'normal'});return ()=>ctx;}});
 const owner={createDocumentFragment:()=>element(),createElement:()=>element()};
 function element(){return {children:[],style:{},ownerDocument:owner,clientWidth:1600,setAttribute(){},addEventListener(type,fn){this[type]=fn;},append(...children){this.children.push(...children);},appendChild(child){this.children.push(child);return child;},replaceChildren(child){this.children=child.children.slice();},querySelector(){return null;}};}
 globalThis.document={getElementById:()=>svg,createElement:tag=>tag==='canvas'?{getContext:()=>({measureText:()=>({width:10,actualBoundingBoxAscent:8,actualBoundingBoxDescent:2,fontBoundingBoxAscent:8,fontBoundingBoxDescent:2})})}:element()};
 VexFlow.Renderer=class {static Backends={SVG:1};resize(){}getContext(){return ctx;}};
 VexFlow.StaveNote=class extends OldNote {constructor(options){notes.push(options);super(options);}};
 console.warn=()=>{};
 try {
  const doc=parseMidiDocument(createThreeTrackFixture()), track=doc.tracks[2], history=createMidiHistory(doc);
  history.trackChange(prepareRestChange(doc,[{track,tick:track.endEvent.tick,duration:'8d'}]));
  const parsed=viewerNotation(serializeMidiDocument(doc)), container=element(), heads={};
  renderSheet({document:parsed.doc,trackRests:parsed.rests,trackClefs:parsed.clefs,noteRanges:{notes:[]},viewState:{getSelectedTrack:()=>2}},container,heads,{offset:0},()=>{});
  assert.ok(notes.some(note=>note.clef==='bass' && note.duration==='8r'));
  assert.ok(!notes.some(note=>note.clef==='treble'));
  assert.ok(container.children[0].children.length>0); heads.sheet(0,true);
  const firstSystem=container.children[0].children[0].children[0]; assert.equal(firstSystem.children.at(-1).style.display,'block');
  const empty=createEmptyMidiDocument(), emptyHistory=createMidiHistory(empty), emptyTrack=empty.tracks[0];
  emptyHistory.setClef(emptyTrack,'bass'); emptyHistory.trackChange(prepareRestChange(empty,[{track:emptyTrack,tick:0,duration:'hd'}]));
  const restOnly=viewerNotation(serializeMidiDocument(empty)); notes.length=0;
  renderSheet({document:restOnly.doc,trackRests:restOnly.rests,trackClefs:restOnly.clefs,noteRanges:{notes:[]},viewState:{getSelectedTrack:()=>0}},element(),{}, {offset:0},()=>{});
  assert.ok(notes.some(note=>note.clef==='bass' && note.duration==='hr'));
  const ordinary=viewerNotation(createCelloStudyFixture()), longContainer=element(), pages={scorePage:0}; longContainer.clientWidth=400; notes.length=0;
  let rerenders=0;
  renderSheet({document:ordinary.doc,trackRests:[],trackClefs:ordinary.clefs,noteRanges:{notes:[]},viewState:{getSelectedTrack:()=>0}},longContainer,{},pages,()=>rerenders++);
  assert.ok(notes.some(note=>note.clef==='bass'));
  const group=longContainer.children[0], measure=group.children.at(-2), jump=group.children.at(-1);
  measure.value='6'; jump.click(); assert.equal(pages.scorePage,1); assert.equal(rerenders,1);
  const input={document:ordinary.doc,trackRests:[],trackClefs:ordinary.clefs,noteRanges:{notes:[]},viewState:{getSelectedTrack:()=>0}};
  renderSheet(input,longContainer,{},pages,()=>{}); const anchored=pages.anchorTick;
  longContainer.clientWidth=1600; renderSheet(input,longContainer,{},pages,()=>{});
  const reflow=createPublishedLayout(ordinary.doc,{isVisible:track=>track.index===0},1600);
  const first=pages.scorePage*4, page=reflow.systems.slice(first,first+4);
  assert.ok(page[0].start<=anchored && page.at(-1).end>anchored);
 } finally {globalThis.document=oldDoc;VexFlow.Renderer=OldRenderer;VexFlow.StaveNote=OldNote;console.warn=oldWarn;}
});
