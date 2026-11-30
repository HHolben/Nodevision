// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMultiLayers.test.mjs
// This test exercises the production MIDI Layers controls and track visibility coordinator with a disposable multitrack document. It verifies actual control dispatch, score refresh, active-track fallback, and event preservation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createThreeTrackFixture } from './MidiMultiFixture.mjs';
import { parseMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { createMidiTrackVisibility } from './MidiTrackVisibility.mjs';
import { createMidiEditorTracks } from './MidiEditorTracks.mjs';
import { createMidiLayersContext } from './MidiLayersContext.mjs';
class FakeElement {
 constructor() { this.style={}; this.dataset={}; this.children=[]; this.attributes={}; }
 appendChild(child){child.parent=this;this.children.push(child);return child;}
 append(...children){for(const child of children) this.appendChild(child);}
 add(child){this.appendChild(child);}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(child=>child!==this);}
 replaceChildren(...children){this.children=[];this.append(...children);}
 setAttribute(key,value){this.attributes[key]=value;}
 querySelectorAll(){return [];}
}
function find(root,predicate){if(predicate(root))return root;for(const child of root.children||[]){const result=find(child,predicate);if(result)return result;}return null;}
test('Layers visibility invokes history and refreshes the active score without deleting notes',()=>{
 const oldDoc=globalThis.document, oldOption=globalThis.Option;
 globalThis.document={createElement:()=>new FakeElement()}; globalThis.Option=class extends FakeElement {constructor(text,value){super();this.text=text;this.value=value;}};
 try {
  const doc=parseMidiDocument(createThreeTrackFixture()), history=createMidiHistory(doc), trackVisibility=createMidiTrackVisibility(), notes=doc.notes.length;
  const state={midiDocument:doc,midiHistory:history,trackVisibility,scoreTrack:doc.tracks[0],trackSelections:new Map(),rendererDiv:{hidden:false},statusDiv:{},currentNotesData:[],insertionCursor:null};
  let renders=0, stops=0, dirty=0;
  const noop=()=>{};
  const adapter=createMidiEditorTracks(state,{selectionSnapshot:()=>null,stopPlayback:()=>stops++,rebuildScoreView:noop,restoreSelection:noop,renderSheetMusic:()=>renders++,syncMIDIToolbarState:noop,syncMidiDirty:()=>dirty++});
  const layers=createMidiLayersContext(doc,{active:()=>state.scoreTrack,visible:track=>trackVisibility.isVisible(track),setVisible:(track,visible)=>adapter.setTrackVisibility(track,visible),select:adapter.selectMidiTrack,setClef:noop,assign:noop,rename:noop,remove:noop,add:noop});
  state.midiLayers=layers; const host=new FakeElement(), detach=layers.attachHost(host);
  const hide=find(host,e=>e.title==='Hide layer'); assert.ok(hide); hide.onclick();
  assert.equal(trackVisibility.isVisible(doc.tracks[0]),false); assert.equal(state.scoreTrack,doc.tracks[1]); assert.equal(stops,0); assert.equal(renders,1); assert.equal(dirty,1); assert.equal(history.dirty,true); assert.equal(doc.notes.length,notes);
  const show=find(host,e=>e.title==='Show layer'); assert.ok(show); show.onclick(); assert.equal(trackVisibility.isVisible(doc.tracks[0]),true); assert.equal(doc.notes.length,notes);
  for(let i=0;i<3;i++) find(host,e=>e.title==='Hide layer').onclick();
  assert.equal(state.rendererDiv.hidden,true); assert.equal(stops,0); assert.equal(doc.notes.length,notes);
  find(host,e=>e.title==='Show layer').onclick(); assert.equal(state.rendererDiv.hidden,false); assert.equal(stops,0);
  detach(); layers.dispose();
 } finally {globalThis.document=oldDoc;globalThis.Option=oldOption;}
});
