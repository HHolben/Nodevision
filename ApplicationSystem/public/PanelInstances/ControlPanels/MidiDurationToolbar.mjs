// Nodevision/ApplicationSystem/public/PanelInstances/ControlPanels/MidiDurationToolbar.mjs
// This module presents the MIDI editor's shared rhythmic values as an accessible toolbar. It renders note and rest notation using the same VexFlow library as the score and delegates every change to the active editor.
import { VexFlow as VF } from '/lib/vexflow/build/esm/entry/vexflow.js';
import { RHYTHMS } from '../EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiRhythmValues.mjs';

const LABELS = {wd:'Dotted whole',w:'Whole',hd:'Dotted half',h:'Half',qd:'Dotted quarter',q:'Quarter','8d':'Dotted eighth','8':'Eighth','16d':'Dotted sixteenth','16':'Sixteenth'};

export function renderDurationNotation(value, mode) {
  const host = document.createElement('span');
  host.setAttribute('aria-hidden', 'true');
  const renderer = new VF.Renderer(host, VF.Renderer.Backends.SVG); renderer.resize(48, 48);
  const stave = new VF.Stave(0, mode === 'rest' ? -30 : -23, 48), ctx = renderer.getContext();
  if (mode === 'rest' && ['w','wd','h','hd'].includes(value)) {
    ctx.setStrokeStyle('#666'); ctx.beginPath(); ctx.moveTo(16,30); ctx.lineTo(38,30); ctx.stroke(); ctx.setStrokeStyle('#000');
  }
  const note = new VF.StaveNote({clef:'treble',keys:['b/4'],duration:value.replace('d','') + (mode === 'rest' ? 'r' : '')});
  if (value.endsWith('d')) VF.Dot.buildAndAttach([note], {all:true});
  note.setStave(stave); note.addToModifierContext(new VF.ModifierContext());
  const tick = new VF.TickContext().addTickable(note).preFormat().setX(0);
  tick.setX(20 - note.getAbsoluteX()); note.setContext(ctx).drawWithStyle();
  return host;
}

export function createMidiDurationToolbar({ modeButton } = {}) {
  const element = document.createElement('div');
  element.setAttribute('role','toolbar'); element.setAttribute('aria-label','Rhythmic duration');
  element.style.cssText = 'display:flex;gap:0;overflow-x:auto;flex:0 0 auto;min-height:48px;touch-action:pan-x;';
  const durations = document.createElement('div');
  durations.style.cssText = 'display:flex;gap:0;flex:1 1 auto;min-width:0;overflow-x:auto;';element.append(durations);
  const controls = new Map();
  const style='width:48px;height:48px;flex:0 0 48px;box-sizing:border-box;margin:0;padding:0;display:grid;place-items:center;cursor:pointer;touch-action:manipulation;';
  for (const [value] of RHYTHMS) {
    const button = document.createElement('button'); button.type = 'button'; button.dataset.midiDuration = value;
    button.style.cssText = style;
    button.addEventListener('click', () => window.NodevisionMIDITools?.setEntryDuration?.(value));
    controls.set(value, button); durations.append(button);
  }
  const dot=document.createElement('button');dot.type='button';dot.dataset.midiDurationDot='';dot.style.cssText=style+'font:28px serif;';dot.textContent='·';dot.title='Toggle dotted duration';dot.setAttribute('aria-label','Toggle dotted duration');
  let currentValue='q';
  dot.addEventListener('click',()=>{if (currentValue) window.NodevisionMIDITools?.setEntryDuration?.(currentValue.endsWith('d') ? currentValue.slice(0,-1) : currentValue+'d');});
  durations.append(dot);
  const slur=document.createElement('button');slur.type='button';slur.dataset.midiSlur='';slur.style.cssText=style+'font:27px serif;';slur.textContent='⌒';slur.title='Slur selected notes';slur.setAttribute('aria-label','Slur selected notes');
  slur.addEventListener('click',()=>window.NodevisionMIDITools?.slurSelection?.());durations.append(slur);
  if (modeButton) element.append(modeButton);
  for (const [command,label,glyph] of [['backspace','Backspace','⌫'],['delete','Delete','⌦']]) {
    const button=document.createElement('button');button.type='button';button.dataset.midiCommand=command;button.style.cssText=style+'font:24px sans-serif;';button.textContent=glyph;button.title=label;button.setAttribute('aria-label',label);
    button.addEventListener('click',()=>command==='backspace' ? window.NodevisionMIDITools?.backspace?.() : window.NodevisionMIDITools?.deleteSelected?.());element.append(button);
  }
  let currentMode = null;
  function update(value, mode) {
    currentValue=value;dot.disabled=!value;dot.setAttribute('aria-pressed',String(Boolean(value?.endsWith('d'))));
    dot.style.background=value?.endsWith('d') ? '#b7d6f3' : '';
    for (const [duration, button] of controls) {
      const label = `${LABELS[duration]} ${mode}`;
      button.setAttribute('aria-label', label); button.title = label;
      button.setAttribute('aria-pressed', String(duration === value));
      button.style.background = duration === value ? '#b7d6f3' : '';
      button.style.boxShadow = duration === value ? 'inset 0 0 0 2px #1769aa' : '';
      if (currentMode !== mode) button.replaceChildren(renderDurationNotation(duration, mode));
    }
    currentMode = mode;
  }
  return { element, update };
}
