// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiTrackTransactions.test.mjs
// These tests verify reversible MIDI track structure and naming changes against canonical events and indexes. They cover header conversion, exact undo, original track identities, unrelated chunks, metadata, and final-track protection.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMidiDocument, serializeMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { unusedMidiChannel } from './MidiTrackTransactions.mjs';
const chunk = bytes => [77,84,114,107,0,0,0,bytes.length,...bytes];
const fixture = () => parseMidiDocument(Uint8Array.from([77,84,104,100,0,0,0,6,0,1,0,2,0,96,...chunk([0,255,81,3,7,161,32,0,192,42,0,144,60,80,96,128,60,0,0,255,47,0]),...chunk([0,255,3,3,79,108,100,0,193,52,0,177,7,99,0,145,64,90,96,129,64,0,0,255,47,0])]).buffer);
test('deleting and restoring a track preserves event identities and unrelated bytes', () => {
 const doc=fixture(),history=createMidiHistory(doc),original=new Uint8Array(serializeMidiDocument(doc)),track=doc.tracks[0],note=doc.notes[0],other=doc.chunks[1].raw.slice();
 history.deleteTrack(track);assert.equal(doc.tracks.length,1);assert.equal(doc.noteOrder.rank(note),-1);assert.deepEqual(parseMidiDocument(serializeMidiDocument(doc)).chunks[0].raw,other);
 history.undo();assert.equal(doc.tracks[0],track);assert.equal(doc.noteOrder.rank(note),0);assert.deepEqual(new Uint8Array(serializeMidiDocument(doc)),original);
 history.redo();assert.equal(doc.tracks.length,1);assert.throws(()=>history.deleteTrack(doc.tracks[0]),/at least one/);
});
test('add and rename tracks survive serialization and history', () => {
 const doc=fixture(),history=createMidiHistory(doc);assert.equal(unusedMidiChannel(doc),2);
 const added=history.addTrack();assert.equal(added.index,2);assert.equal(added.events[1].data[0],194);
 history.renameTrack(added,'Cello 🎵');let reopened=parseMidiDocument(serializeMidiDocument(doc));assert.equal(reopened.tracks.length,3);assert.equal(reopened.tracks[2].events[0].data[1],3);
 history.undo();history.undo();assert.equal(doc.tracks.length,2);history.redo();history.redo();assert.equal(doc.tracks[2],added);
});
test('adding to format zero promotes it to format one and undo restores the original header', () => {
 const bytes=Uint8Array.from([77,84,104,100,0,0,0,6,0,0,0,1,0,96,...chunk([0,255,47,0])]);const doc=parseMidiDocument(bytes.buffer),history=createMidiHistory(doc);
 history.addTrack();assert.equal(parseMidiDocument(serializeMidiDocument(doc)).format,1);history.undo();assert.deepEqual(new Uint8Array(serializeMidiDocument(doc)),bytes);
});
test('new tracks accept notes on their assigned channel and retain history through structural replay', () => {
 const doc=fixture(),history=createMidiHistory(doc),track=history.addTrack();
 const note=history.insert(null,67,96,null,{track,channel:2,tick:0});
 assert.equal(note.on.data[0],0x92);assert.equal(track.endEvent.tick,96);
 history.undo();history.undo();assert.equal(doc.tracks.length,2);
 history.redo();history.redo();assert.equal(doc.noteOrder.rank(note),0);
 const reopened=parseMidiDocument(serializeMidiDocument(doc));assert.equal(reopened.tracks[2].events.find(e=>e.data[0]===0x92).data[1],67);
});
test('all melodic channels used requires an explicit shared choice', () => {
 const doc=fixture(),history=createMidiHistory(doc);
 for (let channel=0;channel<16;channel++) if (channel!==9) doc.tracks[0].events.push({id:doc.nextId++,tick:0,order:100+channel,data:[0xc0|channel,0]});
 assert.equal(unusedMidiChannel(doc),null);assert.throws(()=>history.addTrack(),/No unused/);
 const track=history.addTrack(4);assert.equal(track.events[1].data[0],0xc4);
 assert.throws(()=>history.addTrack(9),/melodic/);
});
