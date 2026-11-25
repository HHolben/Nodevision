// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiPlaybackChase.test.mjs
// These tests exercise reconstruction of held notes and sustain across a transport seek. They verify that program changes do not alter the instrument retained by an already sounding note.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMidiPlaybackChase } from './MidiPlaybackChase.mjs';
test('chase preserves note-on programs and sustain until the pedal is released', () => {
 const chase=createMidiPlaybackChase(), state={program:42,sustain:false}, item=data=>({event:{data},track:0});
 chase.observe(item([144,60,90]),state);state.program=9;state.sustain=true;
 chase.observe(item([128,60,0]),state);chase.observe(item([144,64,90]),state);
 assert.equal(chase.sustained()[0][1][0].program,42);assert.equal(chase.held()[0].program,9);
 chase.observe(item([176,64,0]),state);assert.equal(chase.sustained().length,0);assert.equal(chase.held().length,1);
});
