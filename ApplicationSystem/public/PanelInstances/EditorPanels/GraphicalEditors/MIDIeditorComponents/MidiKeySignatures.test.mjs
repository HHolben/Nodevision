// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiKeySignatures.test.mjs
// These tests verify standard MIDI key-signature interpretation and explicit accidental state without changing canonical note pitches.
import test from 'node:test';
import assert from 'node:assert/strict';
import { midiKeyChanges, keyAtTick, createAccidentalPlanner } from './MidiKeySignatures.mjs';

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
