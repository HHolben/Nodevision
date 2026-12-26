// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiKeySignatures.test.mjs
// These tests verify standard MIDI key-signature interpretation and explicit accidental state without changing canonical note pitches.
import test from 'node:test';
import assert from 'node:assert/strict';
import { midiKeyChanges, keyAtTick, createAccidentalPlanner, diatonicStaffPitch } from './MidiKeySignatures.mjs';

test('key signatures and measure-local accidentals preserve sounding pitches', () => {
  const doc = { division: 96, tracks: [{ events: [
    { tick: 0, data: [255, 89, 2, 1, 0] },
    { tick: 384, data: [255, 89, 2, 255, 0] },
    { tick: 768, data: [255, 89, 2, 0, 1] },
  ] }] };
  const changes = midiKeyChanges(doc);
  assert.deepEqual(changes.map(item => [item.tick, item.name]), [[0, 'G'], [384, 'F'], [768, 'Am']]);
  assert.equal(keyAtTick(changes, 500).name, 'F');
  const spell = createAccidentalPlanner(doc);
  assert.deepEqual(spell(66, 0), { key: 'f#/4', accidental: null });
  assert.deepEqual(spell(65, 96), { key: 'f/4', accidental: 'n' });
  assert.deepEqual(spell(66, 192), { key: 'f#/4', accidental: '#' });
  assert.deepEqual(spell(70, 384), { key: 'bb/4', accidental: null });
  assert.deepEqual(spell(71, 480), { key: 'b/4', accidental: 'n' });
  assert.deepEqual(spell(70, 576), { key: 'bb/4', accidental: 'b' });
  assert.deepEqual(spell(69, 768), { key: 'a/4', accidental: null });
});
test('staff movement follows displayed spelling and the target key signature',()=>{
 const keys=[{tick:0,sf:0},{tick:384,sf:1},{tick:768,sf:-1}];
 for(const [pitch,up,down] of [[60,62,59],[62,64,60],[64,65,62],[71,72,69],[61,62,59]]) {
  assert.equal(diatonicStaffPitch(keys,pitch,0,1),up);assert.equal(diatonicStaffPitch(keys,pitch,0,-1),down);
 }
 assert.equal(diatonicStaffPitch(keys,64,384,1),66); // E to F sharp in G.
 assert.equal(diatonicStaffPitch(keys,65,384,1),67); // Explicit F natural to G.
 assert.equal(diatonicStaffPitch(keys,69,768,1),70); // A to B flat in F.
 assert.equal(diatonicStaffPitch(keys,70,768,1),72); // B flat to C.
 assert.equal(diatonicStaffPitch(keys,0,0,-1),-1);
 assert.equal(diatonicStaffPitch(keys,127,0,1),129);
});
