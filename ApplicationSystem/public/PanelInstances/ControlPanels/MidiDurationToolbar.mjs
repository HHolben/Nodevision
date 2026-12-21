// Nodevision/ApplicationSystem/public/PanelInstances/ControlPanels/MidiDurationToolbar.mjs
// This module presents the MIDI editor's shared rhythmic values as an accessible toolbar. It renders note and rest notation using the same VexFlow library as the score and delegates every change to the active editor.
import { VexFlow as VF } from '/lib/vexflow/build/esm/entry/vexflow.js';
import { RHYTHMS } from '../EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiRhythmValues.mjs';

export const MIDI_DURATION_LABELS = {wd:'Dotted whole',w:'Whole',hd:'Dotted half',h:'Half',qd:'Dotted quarter',q:'Quarter','8d':'Dotted eighth','8':'Eighth','16d':'Dotted sixteenth','16':'Sixteenth'};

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
  durations.style.cssText = 'display:flex;gap:0;flex:1 1 auto;min-width:0;overflow-x:auto;';durations.setAttribute('role','radiogroup');durations.setAttribute('aria-label','Duration input method');element.append(durations);
  const controls = new Map();
  const style='width:48px;height:48px;flex:0 0 48px;box-sizing:border-box;margin:0;padding:0;display:grid;place-items:center;cursor:pointer;touch-action:manipulation;';
  const custom=document.createElement('div');custom.dataset.midiDurationMethod='custom';custom.setAttribute('role','radio');custom.tabIndex=0;custom.style.cssText='height:48px;min-width:146px;display:flex;align-items:center;gap:3px;padding:0 4px;border:1px solid #888;box-sizing:border-box;font:12px sans-serif;';
  const customText=document.createElement('span');customText.textContent='Custom';const customInput=document.createElement('input');customInput.type='number';customInput.min='0.000001';customInput.step='any';customInput.style.width='4.5em';customInput.setAttribute('aria-label','Custom duration in beats');customInput.dataset.midiCustomDuration='';
  const beat=document.createElement('span');beat.textContent='beats';beat.dataset.midiBeatUnit='';custom.append(customText,customInput,beat);durations.append(custom);
  const activateCustom=()=>window.NodevisionMIDITools?.setDurationInputMethod?.('custom');
  custom.addEventListener('click',activateCustom);custom.addEventListener('keydown',e=>{if(e.target===custom && (e.key===' '||e.key==='Enter')){e.preventDefault();activateCustom();}});
  customInput.addEventListener('focus',activateCustom);customInput.addEventListener('change',()=>window.NodevisionMIDITools?.setCustomDuration?.(customInput.value));
  const timed=document.createElement('button');timed.type='button';timed.dataset.midiDurationMethod='timed';timed.setAttribute('role','radio');timed.textContent='Timed';timed.style.cssText=style+'width:60px;flex-basis:60px;font:12px sans-serif;';timed.addEventListener('click',()=>window.NodevisionMIDITools?.setDurationInputMethod?.('timed'));durations.append(timed);
  for (const [value] of RHYTHMS) {
    const button = document.createElement('button'); button.type = 'button'; button.dataset.midiDuration = value;
    button.style.cssText = style;button.setAttribute('role','radio');
    button.addEventListener('click', () => {window.NodevisionMIDITools?.setDurationInputMethod?.('standard');window.NodevisionMIDITools?.setEntryDuration?.(value);});
    controls.set(value, button); durations.append(button);
  }
  const dot=document.createElement('button');dot.type='button';dot.dataset.midiDurationDot='';dot.style.cssText=style+'font:28px serif;';dot.textContent='·';dot.title='Toggle dotted duration';dot.setAttribute('aria-label','Toggle dotted duration');
  let currentValue='q';
  dot.addEventListener('click',()=>{if (currentValue) window.NodevisionMIDITools?.setEntryDuration?.(currentValue.endsWith('d') ? currentValue.slice(0,-1) : currentValue+'d');});
  element.append(dot);
  const slur=document.createElement('button');slur.type='button';slur.dataset.midiSlur='';slur.style.cssText=style+'font:27px serif;';slur.textContent='⌒';slur.title='Slur selected notes';slur.setAttribute('aria-label','Slur selected notes');
  slur.addEventListener('click',()=>window.NodevisionMIDITools?.slurSelection?.());element.append(slur);
  if (modeButton) element.append(modeButton);
  for (const [command,label,glyph] of [['backspace','Backspace','⌫'],['delete','Delete','⌦']]) {
    const button=document.createElement('button');button.type='button';button.dataset.midiCommand=command;button.style.cssText=style+'font:24px sans-serif;';button.textContent=glyph;button.title=label;button.setAttribute('aria-label',label);
    button.addEventListener('click',()=>command==='backspace' ? window.NodevisionMIDITools?.backspace?.() : window.NodevisionMIDITools?.deleteSelected?.());element.append(button);
  }
  let currentMode = null;
  function update(value, mode, method='standard', customValue=1.25, timing={}) {
    currentValue=value;dot.disabled=!value;dot.setAttribute('aria-pressed',String(Boolean(value?.endsWith('d'))));
    custom.setAttribute('aria-checked',String(method==='custom'));custom.style.background=method==='custom'?'#b7d6f3':'';
    if(document.activeElement!==customInput)customInput.value=String(customValue);
    beat.title=timing.beatLabel || 'quarter beat';beat.textContent=timing.beatLabel || 'quarter beat';customInput.title=`Duration in ${timing.beatLabel || 'quarter beat'}s`;
    timed.disabled=Boolean(timing.reason);timed.title=timing.reason || 'Hold a key or rest to choose the nearest duration. Exact ties choose the longer value; long holds stop at a dotted whole.';timed.setAttribute('aria-label',timed.title);timed.setAttribute('aria-checked',String(method==='timed'));timed.style.background=method==='timed'?'#b7d6f3':'';
    dot.style.background=value?.endsWith('d') ? '#b7d6f3' : '';
    for (const [duration, button] of controls) {
      const label = `${MIDI_DURATION_LABELS[duration]} ${mode}`;
      button.setAttribute('aria-label', label); button.title = label;
      const selected=method==='standard' && duration===value;
      button.setAttribute('aria-pressed', String(selected));button.setAttribute('aria-checked',String(selected));
      button.style.background = selected ? '#b7d6f3' : '';
      button.style.boxShadow = selected ? 'inset 0 0 0 2px #1769aa' : '';
      if (currentMode !== mode) button.replaceChildren(renderDurationNotation(duration, mode));
    }
    currentMode = mode;
  }
  return { element, update, customValue:()=>customInput.value, customInput };
}
