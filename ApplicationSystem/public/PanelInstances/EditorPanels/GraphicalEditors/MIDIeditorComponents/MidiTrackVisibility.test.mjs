// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiTrackVisibility.test.mjs
// These tests exercise persistent track visibility, history replay, and active-track fallback independently of mixer state. They verify that hiding all tracks can be reversed without changing note events or stopping playback.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMidiTrackVisibility } from './MidiTrackVisibility.mjs';
import { createMidiEditorTracks } from './MidiEditorTracks.mjs';
import { createMidiMixerState } from './MidiMixerState.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { createThreeTrackFixture } from './MidiMultiFixture.mjs';
import { parseMidiDocument, serializeMidiDocument } from './MidiDocument.mjs';
import { trackClef } from './MidiClefs.mjs';

test('visibility persists without changing notes, clefs, unrelated metadata or mixer state', () => {
 const doc=parseMidiDocument(createThreeTrackFixture()), a=doc.tracks[0], b=doc.tracks[1], history=createMidiHistory(doc);
 const visibility=createMidiTrackVisibility(), mixer=createMidiMixerState(doc), notes=doc.notes.map(n=>[n.track.index,n.on.tick,n.off.tick,...n.on.data]);
 a.events.push({id:doc.nextId++,tick:0,order:-2,data:[255,127,3,1,2,3]});
 mixer.set(a,{mute:true}); history.setVisibility(a,false);
 assert.equal(visibility.isVisible(a),false); assert.equal(visibility.isVisible(b),true); assert.equal(mixer.get(a).mute,true);
 history.undo(); assert.equal(visibility.isVisible(a),true); history.redo(); assert.equal(visibility.isVisible(a),false);
 let reopened=parseMidiDocument(serializeMidiDocument(doc)); assert.equal(visibility.isVisible(reopened.tracks[0]),false);
 assert.equal(trackClef(reopened.tracks[0]),'treble'); assert.ok(reopened.tracks[0].events.some(e=>String(e.data)==='255,127,3,1,2,3'));
 assert.deepEqual(reopened.notes.map(n=>[n.track.index,n.on.tick,n.off.tick,...n.on.data]),notes);
 const next=createMidiHistory(reopened); next.setVisibility(reopened.tracks[0],true); next.setVisibility(reopened.tracks[0],false);
 reopened=parseMidiDocument(serializeMidiDocument(reopened));
 assert.equal(visibility.isVisible(reopened.tracks[0]),false);
 assert.equal(reopened.tracks[0].events.filter(e=>e.data[0]===255&&e.data[1]===127).length,3);
});
test('hiding active track selects a visible track without stopping playback', () => {
 const doc=parseMidiDocument(createThreeTrackFixture()), [a,b,c]=doc.tracks, history=createMidiHistory(doc);
 const state={midiDocument:doc,midiHistory:history,scoreTrack:a,trackVisibility:createMidiTrackVisibility(),trackSelections:new Map(),rendererDiv:{hidden:false},statusDiv:{textContent:''},currentNotesData:[],midiLayers:{refresh() {}}};
 let stops=0, renders=0;
 const adapter=createMidiEditorTracks(state,{stopPlayback:()=>stops++,selectionSnapshot:()=>null,rebuildScoreView(){},restoreSelection(){},renderSheetMusic:()=>renders++,syncMIDIToolbarState(){},syncMidiDirty(){}});
 adapter.setTrackVisibility(a,false); assert.equal(state.scoreTrack,b); assert.equal(stops,0); assert.equal(renders,1);
 adapter.setTrackVisibility(b,false); adapter.setTrackVisibility(c,false); assert.equal(state.rendererDiv.hidden,true); assert.match(state.statusDiv.textContent,/No musical tracks/);
 history.undo(); adapter.refreshTrackVisibility(); assert.equal(state.rendererDiv.hidden,false); assert.equal(state.scoreTrack,c); assert.equal(stops,0);
});

test('format 0 preserves unsupported and invalid visibility metadata', async () => {
 const { createEmptyMidiDocument } = await import('./MidiDocument.mjs');
 const { createMidiHistory } = await import('./MidiHistory.mjs');
 const doc=createEmptyMidiDocument(), track=doc.tracks[0], history=createMidiHistory(doc), visibility=createMidiTrackVisibility();
 const data=text=>{const bytes=[0x7d,...new TextEncoder().encode(text)];return [255,127,bytes.length,...bytes];};
 const future=data('Nodevision:notation:2:visibility:hidden'), invalid=data('Nodevision:notation:1:visibility:invalid');
 track.events.push({id:doc.nextId++,tick:0,order:-3,data:future},{id:doc.nextId++,tick:0,order:-2,data:invalid});
 assert.equal(visibility.isVisible(track),true); history.setClef(track,'bass'); history.setVisibility(track,false);
 let reopened=parseMidiDocument(serializeMidiDocument(doc));
 assert.equal(reopened.format,0); assert.equal(visibility.isVisible(reopened.tracks[0]),false); assert.equal(trackClef(reopened.tracks[0]),'bass');
 assert.ok(reopened.tracks[0].events.some(e=>String(e.data)===String(future)));
 assert.ok(reopened.tracks[0].events.some(e=>String(e.data)===String(invalid)));
 const next=createMidiHistory(reopened); next.setVisibility(reopened.tracks[0],true); next.setVisibility(reopened.tracks[0],false);
 reopened=parseMidiDocument(serializeMidiDocument(reopened));
 assert.equal(reopened.tracks[0].events.filter(e=>e.data[0]===255&&e.data[1]===127).length,4);
});

test('reopened document chooses a visible track and safely retains an all-hidden document', async () => {
 const oldWindow=globalThis.window; globalThis.window={_activePanelTrackingSetup:true,__nvWorkspaceToolbarActionsInstalled:true,__nvPanelHeaderLayoutBound:true,addEventListener(){}};
 try {
  const { createMidiEditorState } = await import('./MidiEditorState.mjs');
  const { createMidiEditorDocument } = await import('./MidiEditorDocument.mjs');
  const doc=parseMidiDocument(createThreeTrackFixture()), history=createMidiHistory(doc);
  history.setVisibility(doc.tracks[0],false);
  let state=createMidiEditorState(); createMidiEditorDocument(state,{isActive:()=>false,updateSelectionType(){}}).extractNotesForEditor(serializeMidiDocument(doc));
  assert.equal(state.scoreTrack.index,1);
  history.setVisibility(doc.tracks[1],false); history.setVisibility(doc.tracks[2],false);
  state=createMidiEditorState(); createMidiEditorDocument(state,{isActive:()=>false,updateSelectionType(){}}).extractNotesForEditor(serializeMidiDocument(doc));
  assert.equal(state.midiDocument.tracks.some(track=>state.trackVisibility.isVisible(track)),false);
 } finally {globalThis.window=oldWindow;}
});
