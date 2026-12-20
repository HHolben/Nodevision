// Nodevision/ApplicationSystem/public/PanelInstances/ControlPanels/MidiKeyboardAppearance.mjs
// This module defines persistent virtual MIDI keyboard appearance preferences and derives colors from absolute MIDI pitches. It shares the application's existing user-preferences record and does not access or modify MIDI documents.
export const MIDI_APPEARANCE_KEY = 'midiVirtualKeyboardAppearance';
export const USER_PREFERENCES_KEY = 'nodevision.userPreferences';
export const PITCH_CLASSES = ['C','C♯ / D♭','D','D♯ / E♭','E','F','F♯ / G♭','G','G♯ / A♭','A','A♯ / B♭','B'];
export const SPECTRUM_COLORS = ['#f5df16','#9ee62e','#27d145','#1fc9a2','#1fc9e8','#305be8','#5135d8','#9b35db','#9126ba','#ed2929','#f16c24','#f49a24'];
export const DEFAULT_MIDI_APPEARANCE = Object.freeze({scheme:'traditional',colors:Object.freeze([...SPECTRUM_COLORS]),octaveBrightness:true,spectrumOctaveOpacity:true,minBrightness:28,maxBrightness:68});
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const finite = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;

export function normalizeMidiAppearance(input) {
  const raw = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const colors = SPECTRUM_COLORS.map((fallback,i) => /^#[0-9a-f]{6}$/i.test(raw.colors?.[i] || '') ? raw.colors[i].toLowerCase() : fallback);
  let minBrightness = clamp(finite(raw.minBrightness,28),20,80), maxBrightness = clamp(finite(raw.maxBrightness,68),20,80);
  if (minBrightness > maxBrightness) [minBrightness,maxBrightness] = [maxBrightness,minBrightness];
  return {scheme:['traditional','spectrum','custom'].includes(raw.scheme) ? raw.scheme : 'traditional',colors,
    octaveBrightness:typeof raw.octaveBrightness === 'boolean' ? raw.octaveBrightness : true,spectrumOctaveOpacity:typeof raw.spectrumOctaveOpacity==='boolean'?raw.spectrumOctaveOpacity:true,minBrightness,maxBrightness};
}

function rgbToHsl(hex) {
  const rgb = [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)/255), max = Math.max(...rgb), min = Math.min(...rgb), delta = max-min;
  let h = 0; const l = (max+min)/2, s = delta ? delta/(1-Math.abs(2*l-1)) : 0;
  if (delta) { if (max===rgb[0]) h=((rgb[1]-rgb[2])/delta)%6; else if (max===rgb[1]) h=(rgb[2]-rgb[0])/delta+2; else h=(rgb[0]-rgb[1])/delta+4; }
  return {h:(h*60+360)%360,s,l};
}
function hslToHex(h, s, l) {
  const chroma=(1-Math.abs(2*l-1))*s, x=chroma*(1-Math.abs((h/60)%2-1)), m=l-chroma/2;
  const rgb=h<60?[chroma,x,0]:h<120?[x,chroma,0]:h<180?[0,chroma,x]:h<240?[0,x,chroma]:h<300?[x,0,chroma]:[chroma,0,x];
  return '#'+rgb.map(v=>Math.round((v+m)*255).toString(16).padStart(2,'0')).join('');
}
export function midiPitchColor(midi, appearance) {
  const pitch=clamp(Math.round(finite(midi,60)),0,127), prefs=normalizeMidiAppearance(appearance);
  const natural = [0,2,4,5,7,9,11].includes(pitch%12);
  if (prefs.scheme==='traditional') return natural ? '#ffffff' : '#111111';
  const base=(prefs.scheme==='spectrum' ? SPECTRUM_COLORS : prefs.colors)[pitch%12];
  if(prefs.scheme==='spectrum') {
    const opacity=prefs.spectrumOctaveOpacity ? clamp((Math.floor(pitch/12)-1)*.2,.1,1) : 1;
    return '#'+[1,3,5].map(i=>Math.round(255*(1-opacity)+parseInt(base.slice(i,i+2),16)*opacity).toString(16).padStart(2,'0')).join('');
  }
  if (prefs.scheme==='custom' && !prefs.octaveBrightness) return base;
  const {h,s}=rgbToHsl(base), register=Math.floor(pitch/12)/10;
  const min=prefs.scheme==='spectrum' ? 28 : prefs.minBrightness, max=prefs.scheme==='spectrum' ? 68 : prefs.maxBrightness;
  return hslToHex(h,s,(min+(max-min)*register)/100);
}
export function contrastingText(hex) {
  const channels=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
  return channels[0]*0.2126+channels[1]*0.7152+channels[2]*0.0722 > 0.179 ? '#000000' : '#ffffff';
}
function readRaw(storage) {
  if (!storage) return {};
  const text=storage.getItem(USER_PREFERENCES_KEY); if (!text) return {};
  const value=JSON.parse(text);
  if (!value || typeof value!=='object' || Array.isArray(value)) throw Error('User preferences are invalid; existing settings were not changed.');
  return value;
}
export function readMidiAppearance(storage = globalThis.localStorage) {
  try { return normalizeMidiAppearance(readRaw(storage)[MIDI_APPEARANCE_KEY]); } catch { return normalizeMidiAppearance(); }
}
export function saveMidiAppearance(input, storage = globalThis.localStorage, target = globalThis.window) {
  if (!storage) throw Error('Browser preferences storage is unavailable.');
  const preferences=readRaw(storage), appearance=normalizeMidiAppearance(input);
  preferences[MIDI_APPEARANCE_KEY]=appearance; storage.setItem(USER_PREFERENCES_KEY,JSON.stringify(preferences,null,2));
  if (target) {
    target.NodevisionUserPreferences={...target.NodevisionUserPreferences,...preferences};
    target.NodevisionState=target.NodevisionState || {}; target.NodevisionState.userPreferences={...target.NodevisionState.userPreferences,...preferences};
    target.dispatchEvent(new CustomEvent('nodevision-user-preferences-changed',{detail:{preferences:target.NodevisionUserPreferences}}));
  }
  return appearance;
}
