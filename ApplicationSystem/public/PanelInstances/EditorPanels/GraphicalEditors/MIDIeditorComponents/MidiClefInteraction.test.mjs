// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiClefInteraction.test.mjs
// These tests exercise the production toolbar dispatch and score cursor geometry for track clef changes and pitch insertion. They use small DOM substitutes so the behavior can be verified without an authenticated browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMidiToolbarAction } from './MidiToolbarActions.mjs';
import { createMidiEditorCursor } from './MidiEditorCursor.mjs';
test('toolbar dialog applies only to the still active track', () => {
 const oldDoc=globalThis.document, oldOption=globalThis.Option;
 const made=[];
 class Element { constructor(tag) { this.tag=tag; this.children=[]; made.push(this); } append(...items) { this.children.push(...items); } add(item) { this.children.push(item); } addEventListener(_,fn) { this.closeFn=fn; } showModal() {} remove() {} }
 globalThis.Option=class { constructor(text,value) { this.text=text; this.value=value; } };
 globalThis.document={createElement:tag=>new Element(tag),body:{append(){}}};
 try {
  const track={events:[]}; let active=track, value=null;
  const action=createMidiToolbarAction({midiCommandsActive:()=>true,getTrack:()=>active,setClef:(clef,t)=>{value=[clef,t];}});
  action('midiTrackClef'); let dialog=made.find(e=>e.tag==='dialog'), select=made.find(e=>e.tag==='select');
  assert.equal(select.value,'auto'); select.value='bass'; dialog.returnValue='apply'; dialog.closeFn(); assert.deepEqual(value,['bass',track]);
  made.length=0; value=null; action('midiTrackClef'); dialog=made.find(e=>e.tag==='dialog'); active={}; dialog.returnValue='apply'; dialog.closeFn(); assert.equal(value,null);
 } finally { globalThis.document=oldDoc; globalThis.Option=oldOption; }
});
test('clicking the fourth line chooses the clef reference pitch', () => {
 const track={}, doc={tracks:[track],noteOrder:{count:()=>0,range:()=>[]}}, selection={state:{ids:new Set()}};
 const context={midiDocument:doc,scoreTrack:track,currentClef:'bass',insertionCursor:{channel:0},mountedSystems:new Map([[0,{staffTop:20,staffBottom:60}]]),scoreLayout:{systems:[{start:0,end:0}]},scoreWidth:500,renderedNoteBoxes:[]};
 const cursor=createMidiEditorCursor(context,{selection,clearNoteSelection(){},refreshNoteHighlights(){}});
 assert.equal(cursor.placeInsertionCursor(100,30),true); assert.equal(context.insertionPitch,53);
 context.currentClef='tenor'; cursor.placeInsertionCursor(100,30); assert.equal(context.insertionPitch,60);
});
