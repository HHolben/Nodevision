// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiPublicationTies.test.mjs
// This module verifies that a sounding note crossing a publication boundary produces matching partial ties on adjacent systems without changing MIDI events.
import assert from 'node:assert/strict';
import { createCelloStudyFixture } from './MidiMultiFixture.mjs';
import { parseMidiDocument, serializeMidiDocument } from './MidiDocument.mjs';
import { renderWrittenNotes } from './MidiWrittenRenderer.mjs';
const bytes=createCelloStudyFixture(),doc=parseMidiDocument(bytes),track=doc.tracks[0],ties=[];
class TickContext { addTickable(){return this;} preFormat(){return this;} setX(){return this;} }
class StaveTie { constructor(value){ties.push(value);} setContext(){return this;} draw(){} }
const vf={TickContext,StaveTie,ModifierContext:class {}};
const state={scoreTrack:null,renderedNoteHitBoxes:[],renderedNoteVisuals:[],renderedNotes:[],renderedNoteXs:[],renderedNoteBoxes:[]};
const make=()=>({setStave(){return this;},addToModifierContext(){},getAbsoluteX(){return 0;},setContext(){return this;},drawWithStyle(){},getBoundingBox(){return {x:0,y:0,w:10,h:10};}});
for(const [start,end] of [[384,768],[768,1152]]) {
 const layout={publication:true,renderLeft:0,renderRight:end-start,xForTick:tick=>tick-start,tickForX:x=>x+start};
 renderWrittenNotes({doc,staff:{track,clef:'bass',top:0},state,layout,stave:{},ctx:{},vf,makeVexNote:make,notationDuration:()=> 'q'});
}
assert.ok(ties.some(tie=>tie.firstNote && !tie.lastNote));assert.ok(ties.some(tie=>!tie.firstNote && tie.lastNote));
assert.deepEqual(new Uint8Array(serializeMidiDocument(doc)),new Uint8Array(bytes));
