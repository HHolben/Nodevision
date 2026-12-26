// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiCaretKeyboard.test.mjs
// These tests verify keyboard ownership, input and modal focus restrictions, harmless boundary handling, and listener replacement for the MIDI composition caret. They invoke the production keyboard dispatcher with isolated DOM substitutes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMidiEditorKeyboard } from './MidiEditorKeyboard.mjs';

test('caret shortcuts respect focus and replace the old listener', () => {
 const prior={document:globalThis.document,window:globalThis.window,Element:globalThis.Element};
 class Element { closest() { return null; } }
 const root=new Element(); root.isConnected=true; root.contains=target=>target===root;
 let listener=null, removed=0, modal=false, active=true, back=0, forward=0, moves=0, jumps=[],ripples=[],transposes=[];
 globalThis.Element=Element;
 globalThis.window={NodevisionState:{currentMode:'MIDIediting'}};
 globalThis.document={activeElement:root,body:new Element(),querySelector:()=>modal?{}:null,addEventListener:(_,fn)=>{listener=fn;},removeEventListener:(_,fn)=>{if(fn===listener) removed++;}};
 try {
  const state={midiRoot:root,trackVisibility:{isVisible:()=>true},scoreTrack:{}};
  const actions={isActive:()=>active,backspaceNote:()=>{back++;return false;},deleteAtCursor:()=>{forward++;return false;},rippleDelete:backward=>ripples.push(backward),transposeSelectedNotes:value=>{transposes.push(value);return true;},moveInsertionCursor:()=>{moves++;return true;},jumpInsertionCursor:(...args)=>{jumps.push(args);return true;}};
  const keyboard=createMidiEditorKeyboard(state,actions); keyboard.registerMIDIHotkeys('a.mid'); keyboard.registerMIDIHotkeys('a.mid'); assert.equal(removed,1);
  const event=(key,target=root)=>({key,target,preventDefault(){this.prevented=true;}});
  let e=event('Backspace'); listener(e); assert.equal(e.prevented,true); assert.equal(back,1);
  e=event('Delete'); listener(e); assert.equal(e.prevented,true); assert.equal(forward,1);
  e=event('Delete');e.shiftKey=true;listener(e);assert.equal(e.prevented,true);
  e=event('Backspace');e.shiftKey=true;listener(e);assert.deepEqual(ripples,[false,true]);
  e=event('ArrowRight'); listener(e); assert.equal(e.prevented,true); assert.equal(moves,1);
  e=event('ArrowUp');listener(e);assert.equal(e.prevented,true);e=event('ArrowDown');listener(e);assert.equal(e.prevented,true);assert.deepEqual(transposes,[1,-1]);
  e=event('ArrowUp');e.shiftKey=true;listener(e);assert.equal(e.prevented,undefined);assert.deepEqual(transposes,[1,-1]);
  const button=new Element();button.closest=selector=>selector.includes('button')?button:null;e=event('ArrowUp',button);listener(e);assert.equal(e.prevented,undefined);
  e=event('Home'); listener(e); assert.equal(e.prevented,true); assert.deepEqual(jumps[0],[false,false]);
  e=event('End'); e.ctrlKey=true; listener(e); assert.equal(e.prevented,true); assert.deepEqual(jumps[1],[true,true]);
  const input=new Element(); input.closest=()=>input; e=event('Backspace',input); listener(e); assert.equal(e.prevented,undefined); assert.equal(back,1);
  modal=true; e=event('Delete'); listener(e); assert.equal(e.prevented,undefined); modal=false;
  active=false; e=event('ArrowRight'); listener(e); assert.equal(e.prevented,undefined); assert.equal(moves,1);
 } finally { Object.assign(globalThis,prior); }
});

test('undo of a note on another track activates its track before restoring selection', async () => {
 const { createThreeTrackFixture } = await import('./MidiMultiFixture.mjs');
 const { parseMidiDocument } = await import('./MidiDocument.mjs');
 const { createMidiHistory } = await import('./MidiHistory.mjs');
 const prior={document:globalThis.document,window:globalThis.window,Element:globalThis.Element};
 class Element { closest(){return null;} }
 const root=new Element(); root.isConnected=true; root.contains=target=>target===root;
 let listener, activated=null, restored=null;
 globalThis.Element=Element; globalThis.window={NodevisionState:{currentMode:'MIDIediting'}};
 globalThis.document={activeElement:root,body:new Element(),querySelector:()=>null,addEventListener:(_,fn)=>{listener=fn;},removeEventListener(){}};
 try {
  const doc=parseMidiDocument(createThreeTrackFixture()), history=createMidiHistory(doc), note=doc.noteOrder.range(doc.tracks[0],0,1)[0], pitch=note.on.data[1];
  history.edit([{note,pitch:pitch+1}],{ids:[note.id],primary:note.id});
  const state={midiRoot:root,midiDocument:doc,midiHistory:history,scoreTrack:doc.tracks[1],trackVisibility:{isVisible:()=>true},currentNotesData:[]};
  const noop=()=>{};
  const actions={isActive:()=>true,stopPlayback:noop,viewportAnchor:()=>null,syncMidiDirty:noop,syncMIDIToolbarState:noop,
   selectMidiTrack:track=>{activated=track;state.scoreTrack=track;state.currentNotesData=doc.noteOrder.range(track,0,doc.noteOrder.count(track)).map(note=>({note}));},
   notationDuration:()=> 'q',restoreSelection:value=>{restored=value;},invalidateNoteSystems:noop,refreshNoteHighlights:noop};
  createMidiEditorKeyboard(state,actions).registerMIDIHotkeys('a.mid');
  const event={key:'z',ctrlKey:true,target:root,preventDefault(){this.prevented=true;}};listener(event);
  assert.equal(event.prevented,true); assert.equal(activated,doc.tracks[0]); assert.equal(note.on.data[1],pitch); assert.equal(restored.primary,note.id);
 } finally {Object.assign(globalThis,prior);}
});

test('undo of a hidden-track edit preserves visibility and redo history', async () => {
 const { createThreeTrackFixture } = await import('./MidiMultiFixture.mjs');
 const { parseMidiDocument } = await import('./MidiDocument.mjs');
 const { createMidiHistory } = await import('./MidiHistory.mjs');
 const { createMidiTrackVisibility } = await import('./MidiTrackVisibility.mjs');
 const prior={document:globalThis.document,window:globalThis.window,Element:globalThis.Element};
 class Element { closest(){return null;} }
 const root=new Element(); root.isConnected=true; root.contains=target=>target===root;
 let listener, renders=0;
 globalThis.Element=Element; globalThis.window={NodevisionState:{currentMode:'MIDIediting'}};
 globalThis.document={activeElement:root,body:new Element(),querySelector:()=>null,addEventListener:(_,fn)=>{listener=fn;},removeEventListener(){}};
 try {
  const doc=parseMidiDocument(createThreeTrackFixture()), history=createMidiHistory(doc), note=doc.noteOrder.range(doc.tracks[0],0,1)[0], pitch=note.on.data[1];
  history.setVisibility(doc.tracks[0],false); history.edit([{note,pitch:pitch+1}]);
  const state={midiRoot:root,midiDocument:doc,midiHistory:history,scoreTrack:doc.tracks[1],trackVisibility:createMidiTrackVisibility()};
  const noop=()=>{};
  const actions={isActive:()=>true,stopPlayback:noop,viewportAnchor:()=>null,syncMidiDirty:noop,rebuildScoreView:noop,renderSheetMusic:()=>renders++,selectMidiTrack:()=>{throw Error('Hidden track selected');}};
  createMidiEditorKeyboard(state,actions).registerMIDIHotkeys('a.mid'); listener({key:'z',ctrlKey:true,target:root,preventDefault(){}});
  assert.equal(note.on.data[1],pitch); assert.equal(state.trackVisibility.isVisible(doc.tracks[0]),false); assert.equal(history.canRedo,true); assert.equal(renders,1);
 } finally {Object.assign(globalThis,prior);}
});
