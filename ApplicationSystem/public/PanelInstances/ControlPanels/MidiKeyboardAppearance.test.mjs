// Nodevision/ApplicationSystem/public/PanelInstances/ControlPanels/MidiKeyboardAppearance.test.mjs
// This module tests virtual keyboard pitch colors and preference persistence independently of MIDI documents. It verifies chromatic mapping, register brightness, validation, and preservation of unrelated user settings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SPECTRUM_COLORS, DEFAULT_MIDI_APPEARANCE, midiPitchColor, normalizeMidiAppearance, readMidiAppearance, saveMidiAppearance, USER_PREFERENCES_KEY } from './MidiKeyboardAppearance.mjs';

const brightness=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)).reduce((a,b)=>a+b,0);
test('spectrum uses twelve pitch classes and fades lower absolute octaves toward white',()=>{
  const spectrum={...DEFAULT_MIDI_APPEARANCE,scheme:'spectrum'};
  const middle=Array.from({length:12},(_,i)=>midiPitchColor(60+i,spectrum));
  assert.equal(new Set(middle).size,12);
  const fixed={scheme:'custom',colors:SPECTRUM_COLORS,octaveBrightness:false};
  for(let i=0;i<12;i++)assert.equal(midiPitchColor(60+i,fixed),SPECTRUM_COLORS[i]);
  const a=middle[9], c=middle[0], d=middle[2], f=middle[5];
  const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  assert.ok(rgb(a)[0]>rgb(a)[1]&&rgb(a)[0]>rgb(a)[2]);
  assert.ok(rgb(c)[0]>rgb(c)[2]&&rgb(c)[1]>rgb(c)[2]);
  assert.ok(rgb(d)[1]>rgb(d)[0]&&rgb(f)[2]>rgb(f)[0]);
  for(let i=0;i<12;i++){
    assert.ok(brightness(midiPitchColor(24+i,spectrum))>brightness(midiPitchColor(60+i,spectrum)));
    assert.ok(brightness(midiPitchColor(60+i,spectrum))>brightness(midiPitchColor(108+i,spectrum)));
  }
  assert.equal(midiPitchColor(60,spectrum),midiPitchColor(60,spectrum));
  assert.equal(midiPitchColor(60,{scheme:'traditional'}),'#ffffff');
  assert.equal(midiPitchColor(61,{scheme:'traditional'}),'#111111');
  const channel=hex=>parseInt(hex.slice(3,5),16),red=SPECTRUM_COLORS[9];
  for(const [pitch,alpha] of [[33,.2],[45,.4],[57,.6],[69,.8],[81,1]]) {
    assert.equal(channel(midiPitchColor(pitch,spectrum)),Math.round(255*(1-alpha)+parseInt(red.slice(3,5),16)*alpha));
  }
  assert.equal(midiPitchColor(33,{...spectrum,spectrumOctaveOpacity:false}),red);
});
test('custom pitch colors, bounds and octave switch are validated',()=>{
  const colors=[...SPECTRUM_COLORS];colors[9]='#123456';
  const fixed=normalizeMidiAppearance({scheme:'custom',colors,octaveBrightness:false,minBrightness:90,maxBrightness:10});
  assert.deepEqual([fixed.minBrightness,fixed.maxBrightness],[20,80]);
  assert.equal(midiPitchColor(57,fixed),'#123456');assert.equal(midiPitchColor(69,fixed),'#123456');
  assert.notEqual(midiPitchColor(57,{...fixed,octaveBrightness:true}),midiPitchColor(69,{...fixed,octaveBrightness:true}));
  assert.equal(normalizeMidiAppearance({scheme:'bad',colors:['invalid']}).colors[0],SPECTRUM_COLORS[0]);
});
test('appearance saves in existing user preferences and preserves unrelated data',()=>{
  const values=new Map([[USER_PREFERENCES_KEY,JSON.stringify({theme:'dark',editorTabSize:4})]]);
  const storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
  const appearance=saveMidiAppearance({scheme:'custom',octaveBrightness:false,colors:['#112233']},storage,null);
  assert.equal(appearance.scheme,'custom');assert.equal(readMidiAppearance(storage).colors[0],'#112233');
  assert.deepEqual(Object.keys(JSON.parse(values.get(USER_PREFERENCES_KEY))).sort(),['editorTabSize','midiVirtualKeyboardAppearance','theme']);
  values.set(USER_PREFERENCES_KEY,'invalid');assert.throws(()=>saveMidiAppearance({},storage,null));assert.equal(values.get(USER_PREFERENCES_KEY),'invalid');
});
