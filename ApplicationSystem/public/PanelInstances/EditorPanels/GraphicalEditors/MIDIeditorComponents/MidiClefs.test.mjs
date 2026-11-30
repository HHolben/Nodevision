// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiClefs.test.mjs
// These tests verify staff reference positions and reversible, independent clef metadata changes through the canonical MIDI document and its history. They also exercise unknown metadata preservation and repeated serialization.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLEFS, staffPositionToMidi, midiToStaffPosition, trackClef } from './MidiClefs.mjs';
import { parseMidiDocument, serializeMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
const chunk = data => [77,84,114,107,0,0,0,data.length,...data];
const make = count => Uint8Array.from([77,84,104,100,0,0,0,6,0,count-1,0,count,1,224,...Array.from({length:count},()=>chunk([0,255,127,3,1,2,3,0,144,48,92,96,128,48,32,0,255,47,0])).flat()]).buffer;
test('each clef maps its reference line and ledger positions', () => {
 for (const [name, clef] of Object.entries(CLEFS)) {
  assert.equal(staffPositionToMidi(name, (clef.line - 1) * 2), clef.reference);
  for (let pos = -8; pos <= 16; pos++) assert.equal(midiToStaffPosition(name, staffPositionToMidi(name, pos)), pos);
 }
});
test('per-track clefs survive history and format 0 and 1 serialization', () => {
 for (const count of [1,2]) {
  const input=make(count), doc=parseMidiDocument(input), history=createMidiHistory(doc), track=doc.tracks[0];
  const notes=doc.notes.map(n=>[n.on.tick,n.off.tick,...n.on.data,...n.off.data]);
  assert.equal(trackClef(track),'auto'); history.setClef(track,'bass'); assert.equal(history.dirty,true);
  if(count===2) { history.setClef(doc.tracks[1],'treble'); assert.equal(trackClef(track),'bass'); history.undo(); }
  history.undo(); assert.equal(trackClef(track),'auto'); history.redo(); assert.equal(trackClef(track),'bass');
  let reopened=parseMidiDocument(serializeMidiDocument(doc));
  assert.equal(trackClef(reopened.tracks[0]),'bass');
  assert.deepEqual(reopened.notes.map(n=>[n.on.tick,n.off.tick,...n.on.data,...n.off.data]),notes);
  assert.ok(reopened.tracks[0].events.some(e=>String(e.data)==='255,127,3,1,2,3'));
  const again=createMidiHistory(reopened); again.setClef(reopened.tracks[0],'tenor'); again.setClef(reopened.tracks[0],'bass');
  reopened=parseMidiDocument(serializeMidiDocument(reopened));
  assert.equal(trackClef(reopened.tracks[0]),'bass');
  assert.equal(reopened.tracks[0].events.filter(e=>e.data[0]===255&&e.data[1]===127).length,2);
  assert.throws(()=>again.setClef(again.lastReplay?.track || doc.tracks[0], 'invalid'));
 }
});
test('malformed and future metadata remain untouched while assigning a valid clef', () => {
 const bytes = new TextEncoder().encode('Nodevision:notation:2:clef:bass');
 const future = [255,127,bytes.length+1,0x7d,...bytes];
 const invalid = [...new TextEncoder().encode('Nodevision:notation:1:clef:unknown')];
 const event = [255,127,invalid.length+1,0x7d,...invalid];
 const body = [0,...future,0,...event,0,255,127,2,0x7d,0,0,255,47,0];
 const input=Uint8Array.from([77,84,104,100,0,0,0,6,0,0,0,1,1,224,...chunk(body)]).buffer;
 const doc=parseMidiDocument(input); assert.equal(trackClef(doc.tracks[0]),'auto');
 createMidiHistory(doc).setClef(doc.tracks[0],'bass');
 const reopened=parseMidiDocument(serializeMidiDocument(doc));
 assert.deepEqual(reopened.tracks[0].events.slice(1,4).map(e=>e.data),[future,event,[255,127,2,0x7d,0]]);
 assert.equal(trackClef(reopened.tracks[0]),'bass');
});
test('staff dragging follows diatonic positions and preserves sharp spelling', async () => {
 const { midiFromStaffDrag } = await import('./MidiClefs.mjs');
 for (const [clef,pitch] of [['treble',67],['bass',53],['alto',60],['tenor',60]]) {
  const position=midiToStaffPosition(clef,pitch);
  assert.equal(midiFromStaffDrag(clef,pitch,-5,5),staffPositionToMidi(clef,position+1));
  assert.equal(midiFromStaffDrag(clef,pitch+1,-5,5),staffPositionToMidi(clef,position+1)+1);
 }
});
