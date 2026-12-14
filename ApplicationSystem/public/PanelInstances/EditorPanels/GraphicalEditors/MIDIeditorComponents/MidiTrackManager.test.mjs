// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiTrackManager.test.mjs
// These tests verify that track management requires confirmation and coordinates mutations through the editor history. They exercise cancellation, naming, and structural notifications without relying on browser dialogs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { createMidiTrackManager } from './MidiTrackManager.mjs';
test('manager cancels deletion and coordinates add and rename', async () => {
 const bytes=Uint8Array.from([77,84,104,100,0,0,0,6,0,0,0,1,0,96,77,84,114,107,0,0,0,4,0,255,47,0]);
 const doc=parseMidiDocument(bytes.buffer),history=createMidiHistory(doc),calls=[];
 globalThis.window={confirm:()=>false,prompt:()=> 'Renamed'};
 const manage=createMidiTrackManager(doc,history,{active:()=>doc.tracks[0],selection:()=>null,beforeStructure:()=>calls.push('before'),changed:()=>calls.push('changed'),renamed:()=>calls.push('renamed'),error:error=>{throw error}});
 await manage('remove',doc.tracks[0]);assert.equal(history.dirty,false);assert.deepEqual(calls,[]);
 await manage('add');assert.equal(doc.tracks.length,2);assert.deepEqual(calls,['before','changed']);
 await manage('rename',doc.tracks[1]);assert.equal(calls.at(-1),'renamed');assert.equal(history.canUndo,true);
 delete globalThis.window;
});
