// Nodevision/ApplicationSystem/public/PanelInstances/ControlPanels/VirtualMidiPiano.mjs
// This module renders the responsive piano keys and octave controls for the virtual MIDI keyboard. It displays disabled note keys in rest mode while retaining the existing pitch and navigation callbacks.
import { keyboardLayout } from './VirtualMidiKeyboardLayout.mjs';
import { midiPitchColor, contrastingText } from './MidiKeyboardAppearance.mjs';

const NAMES = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
export function noteName(midi) {
  const note = Math.max(0, Math.min(127, Math.round(Number(midi))));
  return `${NAMES[note % 12]}${Math.floor(note / 12) - 1}`;
}
function ensureKeyStyles() {
  if (document.getElementById('nv-midi-piano-key-styles')) return;
  const style=document.createElement('style');style.id='nv-midi-piano-key-styles';
  style.textContent=`.nv-midi-piano-key:not(:disabled):hover{filter:brightness(1.16)}
.nv-midi-piano-key:not(:disabled):active,.nv-midi-piano-key[data-midi-sounding="true"]{filter:brightness(.8);transform:translateY(2px)}
.nv-midi-piano-key:focus-visible{outline:2px solid #1769aa;outline-offset:-3px;z-index:4!important}`;
  document.head.appendChild(style);
}
export function applyMidiPianoAppearance(keyboard, mode, appearance) {
  for (const key of keyboard.querySelectorAll('[data-midi]')) {
    const accidental=key.dataset.midiKeyType==='accidental', disabled=mode==='rest';
    const color=disabled ? (accidental?'#999999':'#dedede') : midiPitchColor(Number(key.dataset.midi),appearance);
    key.disabled=disabled; key.style.backgroundColor=color; key.style.color=disabled ? (accidental?'#ffffff':'#555555') : contrastingText(color);
    key.style.borderColor=accidental ? (disabled?'#777':'#171717') : '#777';
    key.style.boxShadow=accidental ? '0 2px 3px rgba(0,0,0,.5), inset 0 -3px 0 rgba(0,0,0,.25)' : 'inset 0 -2px 0 rgba(0,0,0,.12)';
  }
}
export function renderMidiPiano(keyboard, baseMidi, mode, octaveDown, octaveUp, bindPreview, appearance) {
  if (keyboard.clientWidth <= 0 || keyboard.clientHeight <= 0) return;
  ensureKeyStyles();
  keyboard.innerHTML = '';
  const styles = window.getComputedStyle(keyboard);
  const horizontal = (parseFloat(styles.paddingLeft) || 0) + (parseFloat(styles.paddingRight) || 0);
  const vertical = (parseFloat(styles.paddingTop) || 0) + (parseFloat(styles.paddingBottom) || 0);
  const {whiteKeys,blackKeys,whiteWidth} = keyboardLayout(baseMidi, keyboard.clientWidth - horizontal);
  const height = Math.max(0, keyboard.clientHeight - vertical), blackHeight = Math.floor(height * 0.62), blackWidth = whiteWidth * 0.62;
  const row = document.createElement('div');
  row.style.cssText = `display:flex;height:${height}px;position:relative;width:${whiteWidth * (whiteKeys.length + 2)}px;`;
  keyboard.appendChild(row);
  const controlStyle = `width:${whiteWidth}px;height:${height}px;flex:0 0 ${whiteWidth}px;box-sizing:border-box;border:1px solid #777;background:#d1d9e4;color:#253b55;display:flex;align-items:flex-end;justify-content:center;padding:2px;font:11px sans-serif;overflow:hidden;`;
  octaveDown.style.cssText = controlStyle; octaveUp.style.cssText = controlStyle;
  octaveDown.disabled = baseMidi <= 0; octaveUp.disabled = baseMidi >= 120;
  row.appendChild(octaveDown);
  const key = (midi,type) => { const el = document.createElement('button'); el.type = 'button'; el.className='nv-midi-piano-key'; el.textContent = noteName(midi); el.dataset.midi = String(midi); el.dataset.midiKeyType=type; el.disabled = mode === 'rest'; bindPreview(el,midi); return el; };
  for (const midi of whiteKeys) {
    const el = key(midi,'natural');
    el.style.cssText = `width:${whiteWidth}px;height:${height}px;border:1px solid #777;box-sizing:border-box;background:${el.disabled ? '#dedede' : '#fff'};color:${el.disabled ? '#777' : '#111'};display:flex;align-items:flex-end;justify-content:center;padding:0 0 ${Math.min(8,Math.max(2,height*0.08))}px;font:12px sans-serif;flex:0 0 ${whiteWidth}px;overflow:hidden;`;
    row.appendChild(el);
  }
  row.appendChild(octaveUp);
  for (const {midi,after} of blackKeys) {
    const el = key(midi,'accidental');
    el.style.cssText = `position:absolute;left:${(after+1)*whiteWidth-blackWidth/2}px;top:0;width:${blackWidth}px;height:${blackHeight}px;border:1px solid ${el.disabled ? '#888' : '#111'};box-sizing:border-box;background:${el.disabled ? '#999' : '#111'};color:${el.disabled ? '#eee' : '#fff'};z-index:2;font:10px sans-serif;display:flex;align-items:flex-end;justify-content:center;padding:0 0 ${Math.min(6,Math.max(1,blackHeight*0.08))}px;overflow:hidden;`;
    row.appendChild(el);
  }
  applyMidiPianoAppearance(keyboard, mode, appearance);
}
