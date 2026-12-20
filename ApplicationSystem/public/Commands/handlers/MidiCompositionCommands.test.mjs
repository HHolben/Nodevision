// Nodevision/ApplicationSystem/public/Commands/handlers/MidiCompositionCommands.test.mjs
// This module verifies that the registered MIDI composition command targets only an active editor. It confirms that toggling changes the editor-owned mode rather than creating a separate command state.
import test from 'node:test';
import assert from 'node:assert/strict';
import { getNodevisionCommandDefinition, getNodevisionCommandHandler } from '../NodevisionCommandRegistry.mjs';

test('registered MIDI mode command follows the active editor', async () => {
  const oldWindow=globalThis.window;let mode='note', active=true;
  globalThis.window={NodevisionMIDITools:{isActive:()=>active,getCompositionMode:()=>mode,setCompositionMode:value=>{mode=value;return true;}}};
  try {
    assert.equal(getNodevisionCommandDefinition('midi.composition.toggleMode').category,'MIDI');
    const toggle=await getNodevisionCommandHandler('midi.composition.toggleMode');
    assert.equal(toggle(),true);assert.equal(mode,'rest');assert.equal(toggle(),true);assert.equal(mode,'note');
    active=false;assert.equal(toggle(),false);assert.equal(mode,'note');
  } finally {globalThis.window=oldWindow;}
});

test('registered lyrics tool activates only for the active editor',async()=>{
 const oldWindow=globalThis.window;let active=true,tool='midi-compose';
 globalThis.window={NodevisionMIDITools:{isActive:()=>active,setMouseTool:value=>{tool=value;return true;}}};
 try { const select=await getNodevisionCommandHandler('midi.tool.lyrics');assert.equal(select(),true);assert.equal(tool,'midi-lyrics');active=false;assert.equal(select(),false); }
 finally {globalThis.window=oldWindow;}
});

test('registered dot and slur commands use the active editor',async()=>{
  const oldWindow=globalThis.window;let duration='q',calls=0,active=true;
  globalThis.window={NodevisionMIDITools:{isActive:()=>active,getEntryDuration:()=>duration,setEntryDuration:value=>{duration=value;},slurSelection:()=>{calls++;return true;}}};
  try {
    const dot=await getNodevisionCommandHandler('midi.composition.toggleDot'),slur=await getNodevisionCommandHandler('midi.composition.toggleSlur');
    assert.equal(dot(),true);assert.equal(duration,'qd');assert.equal(dot(),true);assert.equal(duration,'q');
    assert.equal(slur(),true);assert.equal(calls,1);active=false;assert.equal(dot(),false);assert.equal(slur(),false);
  } finally {globalThis.window=oldWindow;}
});
