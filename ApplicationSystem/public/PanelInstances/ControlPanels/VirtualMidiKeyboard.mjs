// Nodevision/ApplicationSystem/public/PanelInstances/ControlPanels/VirtualMidiKeyboard.mjs
// This file renders a virtual MIDI keyboard control panel for sheet music entry.

import { playMidi } from "./VirtualMidiKeyboardAudio.mjs";
import { noteName, renderMidiPiano, applyMidiPianoAppearance } from './VirtualMidiPiano.mjs';
import { readMidiAppearance, normalizeMidiAppearance, MIDI_APPEARANCE_KEY, USER_PREFERENCES_KEY } from './MidiKeyboardAppearance.mjs';
import { createMidiDurationToolbar, renderDurationNotation, MIDI_DURATION_LABELS } from './MidiDurationToolbar.mjs';
import { dispatchNodevisionCommand } from '../../Commands/NodevisionCommandDispatcher.mjs';

const KEYBOARD_KEYS = new Map([
  ["a", 60], ["w", 61], ["s", 62], ["e", 63], ["d", 64], ["f", 65],
  ["t", 66], ["g", 67], ["y", 68], ["h", 69], ["u", 70], ["j", 71], ["k", 72],
]);

export async function setupPanel(panel, instanceVars = {}) {
  const host=panel;host.innerHTML = "";
  // The tab host controls its own display style on activation; keep the
  // keyboard's flex layout in an inner element that the host does not reset.
  panel=document.createElement('div');panel.dataset.midiKeyboardSurface='';host.append(panel);
  Object.assign(panel.style, {
    display: "flex",
    flexDirection: "column",
    height: "100%",
    width: "100%",
    minHeight: "0",
    flex: "1 1 auto",
    boxSizing: "border-box",
    overflowY: "auto",
    overflowX: "hidden",
    padding: "4px 8px",
    gap: "0",
  });

  const state = {
    baseMidi: Number.isFinite(Number(instanceVars.baseMidi)) ? Math.max(0, Math.min(120, Math.trunc(Number(instanceVars.baseMidi)))) : 60,
  };

  const header = document.createElement("div");
  header.style.cssText = "display:flex;align-items:center;gap:8px;flex:0 0 auto;min-height:24px;overflow-x:auto;";
  const title = document.createElement("strong");
  title.textContent = "MIDI Keyboard";
  header.appendChild(title);
  const status = document.createElement("div");
  status.style.cssText = "flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:12px monospace;color:#555;";
  header.appendChild(status);

  const octaveDown = button("− octave");
  const octaveUp = button("+ octave");
  octaveDown.setAttribute('aria-label', 'Octave Down'); octaveDown.title = 'Octave Down';
  octaveUp.setAttribute('aria-label', 'Octave Up'); octaveUp.title = 'Octave Up';
  panel.appendChild(header);

  const modeButton = button('');
  modeButton.dataset.midiCompositionMode = '';
  modeButton.style.cssText = 'width:112px;height:48px;flex:0 0 112px;box-sizing:border-box;margin:0;padding:0 3px;touch-action:manipulation;font:600 13px sans-serif;display:flex;align-items:center;justify-content:center;white-space:nowrap;';
  const toolbar = createMidiDurationToolbar({ modeButton });
  panel.appendChild(toolbar.element);

  const keyboard = document.createElement("div");
  keyboard.dataset.midiPiano = '';
  keyboard.style.cssText = "position:relative;flex:1 1 0;min-height:0;overflow:hidden;border:1px solid #b8b8b8;background:#d9d9d9;padding:0 8px;box-sizing:border-box;";
  panel.appendChild(keyboard);
  let resizeFrame = null;
  let renderPending = false;
  const heldKeys = new Map();
  const sounding = new Set();
  const soundingPitches = new Map();
  const heldRests = new Set();
  let appearance = readMidiAppearance();
  let displayedDuration = window.NodevisionMIDITools?.getEntryDuration?.() ?? 'q';
  let displayedMode = window.NodevisionMIDITools?.getCompositionMode?.() ?? 'note';
  const modeIcons = {note:renderDurationNotation('q','note'),rest:renderDurationNotation('q','rest')};
  for (const icon of Object.values(modeIcons)) { icon.style.width = '32px'; icon.style.height = '32px'; icon.firstChild.style.cssText = 'width:32px;height:32px;'; }
  function updateControls() {
    const tools=window.NodevisionMIDITools,timing=tools?.getDurationTiming?.() || {reason:'Open an active MIDI score first.'};
    if(tools?.getDurationInputMethod?.()==='timed' && timing.reason)tools.setDurationInputMethod?.('standard');
    toolbar.update(displayedDuration, displayedMode,tools?.getDurationInputMethod?.() || 'standard',tools?.getCustomDuration?.() ?? 1.25,timing);
    modeButton.replaceChildren(modeIcons[displayedMode], document.createTextNode(displayedMode === 'rest' ? 'Rest mode' : 'Note mode'));
    modeButton.setAttribute('aria-label', displayedMode === 'rest' ? 'Rest mode; switch to note mode' : 'Note mode; switch to rest mode');
    modeButton.setAttribute('aria-pressed', String(displayedMode === 'rest'));
    modeButton.title = displayedMode === 'rest' ? 'Switch to Note mode' : 'Switch to Rest mode';
  }
  const updateDuration = event => { displayedDuration = event.detail; updateControls();if(displayedMode==='rest')scheduleRender(); };
  const updateMode = event => {
    if (!['note','rest'].includes(event.detail) || displayedMode === event.detail) return;
    displayedMode = event.detail;
    cancelAll();updateControls();scheduleRender();
  };
  const updateAppearance = event => {
    appearance = event?.detail?.preferences ? normalizeMidiAppearance(event.detail.preferences[MIDI_APPEARANCE_KEY]) : readMidiAppearance();
    applyMidiPianoAppearance(keyboard, displayedMode, appearance);
  };
  const storageChanged = event => { if (event.key === USER_PREFERENCES_KEY || event.key === null) updateAppearance(); };
  modeButton.addEventListener('click', () => { dispatchNodevisionCommand('midi.composition.toggleMode').catch(error => console.error('MIDI mode change failed:', error)); });
  window.addEventListener('nodevision-midi-entry-duration', updateDuration);
  window.addEventListener('nodevision-midi-composition-mode', updateMode);
  window.addEventListener('nodevision-user-preferences-changed', updateAppearance);
  window.addEventListener('storage', storageChanged);
  const durationMethodChanged=()=>{updateControls();if(displayedMode==='rest')scheduleRender();};
  const editorChanged=()=>{cancelAll();const tools=window.NodevisionMIDITools;displayedDuration=tools?.getEntryDuration?.() ?? 'q';displayedMode=tools?.getCompositionMode?.() ?? 'note';updateControls();scheduleRender();};
  window.addEventListener('nodevision-midi-duration-method',durationMethodChanged);
  window.addEventListener('nodevision-midi-context-changed',editorChanged);
  window.addEventListener('nodevision-midi-timing-context',updateControls);
  updateControls();

  // Track pointer-held previews and release them when the gesture ends.
  function bindPreview(key, midi) {
    const pointers=new Map();
    key.addEventListener('pointerdown', event => {if(event.button>0)return;event.preventDefault();try{key.setPointerCapture?.(event.pointerId);}catch{}const release=pressMidi(midi);if(release)pointers.set(event.pointerId,release);});
    const finish=(event,commit)=>{const release=pointers.get(event.pointerId);pointers.delete(event.pointerId);release?.(commit);};
    key.addEventListener('pointerup',event=>finish(event,true));
    key.addEventListener('pointercancel',event=>finish(event,false));
    key.addEventListener('lostpointercapture',event=>finish(event,false));
  }

  function scheduleRender() {
    if (resizeFrame !== null) cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = null;
      if(sounding.size || heldRests.size){renderPending=true;return;}
      renderPending=false;
      if(displayedMode==='rest')renderRest();else renderMidiPiano(keyboard, state.baseMidi, displayedMode, octaveDown, octaveUp, bindPreview, appearance);
      for (const midi of soundingPitches.keys()) keyboard.querySelector(`[data-midi="${midi}"]`)?.setAttribute('data-midi-sounding','true');
    });
  }

  function inputDuration(tools) {
    if(tools?.getDurationInputMethod?.()!=='custom')return undefined;
    if(!tools.setCustomDuration?.(toolbar.customValue()))throw Error('Enter a valid custom duration.');
    return tools.customDurationTicks();
  }
  function timedEstimate(tools,started) {
    let frame=0,active=true;
    const update=()=>{if(!active)return;try{const value=tools.quantizeHeldDuration(performance.now()-started);status.textContent=`Held: ${MIDI_DURATION_LABELS[value] || value}`; }catch{}frame=requestAnimationFrame(update);};
    frame=requestAnimationFrame(update);return ()=>{active=false;cancelAnimationFrame(frame);};
  }
  function pressMidi(midi) {
    const tools = window.NodevisionMIDITools;
    if (tools?.getCompositionMode?.() === 'rest') return null;
    const method=tools?.getDurationInputMethod?.() || 'standard';let duration;
    try {if(method==='timed' && tools.getDurationTiming().reason)throw Error(tools.getDurationTiming().reason);if(method==='custom')duration=inputDuration(tools);}
    catch(error){status.textContent=error.message;return null;}
    const stop = tools?.preview ? tools.preview(midi) : (playMidi(midi), null);
    const started=performance.now(),stopEstimate=method==='timed'?timedEstimate(tools,started):()=>{};
    soundingPitches.set(midi,(soundingPitches.get(midi)||0)+1);
    keyboard.querySelector(`[data-midi="${midi}"]`)?.setAttribute('data-midi-sounding','true');
    const release = (commit=true) => {
      if (!sounding.delete(release)) return;
      stopEstimate();
      const count=(soundingPitches.get(midi)||1)-1;
      if (count) soundingPitches.set(midi,count); else { soundingPitches.delete(midi); keyboard.querySelector(`[data-midi="${midi}"]`)?.removeAttribute('data-midi-sounding'); }
      stop?.();
      if(commit && method==='timed' && window.NodevisionMIDITools===tools && tools?.isActive?.() && tools.getCompositionMode?.()==='note' && tools.getDurationInputMethod?.()==='timed') {
        try {const value=tools.quantizeHeldDuration(performance.now()-started);tools.insertMidiNote(midi,value);status.textContent=`Inserted ${noteName(midi)} (${value}).`;}catch(error){status.textContent=error.message;}
      }
      if(renderPending && !sounding.size && !heldRests.size)scheduleRender();
    };
    sounding.add(release);
    if (method!=='timed' && typeof tools?.insertMidiNote === "function") {
      tools.insertMidiNote(midi,duration);
      status.textContent = `Inserted ${noteName(midi)} (${midi}).`;
    } else {
      status.textContent = `Played ${noteName(midi)} (${midi}).`;
    }
    return release;
  }

  function renderRest() {
    keyboard.replaceChildren();
    const rest=button('');rest.dataset.midiRestButton='';rest.setAttribute('aria-label','Insert rest');
    rest.style.cssText='width:100%;height:100%;border:1px solid #777;box-sizing:border-box;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:4px;touch-action:none;background:#eee;color:#111;font:600 16px sans-serif;';
    const icon=renderDurationNotation(displayedDuration || 'q','rest');icon.style.transform='scale(1.5)';
    const caption=document.createElement('span'),detail=document.createElement('small');caption.textContent='Insert rest';
    const tools=window.NodevisionMIDITools,method=tools?.getDurationInputMethod?.() || 'standard';
    detail.textContent=method==='timed'?'Hold to set duration':method==='custom'?`${tools?.getCustomDuration?.() ?? ''} ${tools?.getDurationTiming?.().beatLabel || 'beats'}`:`${MIDI_DURATION_LABELS[displayedDuration] || 'Quarter'} rest`;
    rest.append(icon,caption,detail);
    const held=new Map();
    const begin=()=>{
      const tools=window.NodevisionMIDITools,method=tools?.getDurationInputMethod?.() || 'standard';let duration;
      try {if(method==='timed' && tools.getDurationTiming().reason)throw Error(tools.getDurationTiming().reason);if(method==='custom')duration=inputDuration(tools);}
      catch(error){status.textContent=error.message;return null;}
      const started=performance.now(),stopEstimate=method==='timed'?timedEstimate(tools,started):()=>{};
      rest.style.background='#ffd700';
      const release=(commit=true)=>{if(!heldRests.delete(release))return;stopEstimate();if(!heldRests.size)rest.style.background='#eee';
        if(commit && method==='timed' && window.NodevisionMIDITools===tools && tools?.isActive?.() && tools.getCompositionMode?.()==='rest' && tools.getDurationInputMethod?.()==='timed')try{tools.insertRest(tools.quantizeHeldDuration(performance.now()-started));}catch(error){status.textContent=error.message;}
        if(renderPending && !sounding.size && !heldRests.size)scheduleRender();};
      heldRests.add(release);if(method!=='timed')tools?.insertRest?.(duration);return release;
    };
    rest.addEventListener('pointerdown',e=>{if(e.button>0)return;e.preventDefault();try{rest.setPointerCapture?.(e.pointerId);}catch{}const release=begin();if(release)held.set(e.pointerId,release);});
    const finish=(e,commit)=>{const release=held.get(e.pointerId);held.delete(e.pointerId);release?.(commit);};
    rest.addEventListener('pointerup',e=>finish(e,true));rest.addEventListener('pointercancel',e=>finish(e,false));rest.addEventListener('lostpointercapture',e=>finish(e,false));
    rest.addEventListener('keydown',e=>{if((e.key===' '||e.key==='Enter')&&!e.repeat){e.preventDefault();const release=begin();if(release)held.set(e.key,release);}});
    rest.addEventListener('keyup',e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();const release=held.get(e.key);held.delete(e.key);release?.(true);}});
    rest.addEventListener('click',e=>{if(e.detail===0 && !held.size){const release=begin();release?.(true);}});
    keyboard.append(rest);
  }
  function cancelAll() {for(const release of [...sounding])release(false);for(const release of [...heldRests])release(false);heldKeys.clear();}

  octaveDown.addEventListener("click", () => {
    state.baseMidi = Math.max(0, state.baseMidi - 12);
    scheduleRender();
  });
  octaveUp.addEventListener("click", () => {
    state.baseMidi = Math.min(120, state.baseMidi + 12);
    scheduleRender();
  });

  const keydown = (event) => {
    const tools = window.NodevisionMIDITools;
    if (!tools?.isActive?.() || document.querySelector('dialog[open], [aria-modal="true"]')) return;
    const focus = event.target === document.body ? document.activeElement : event.target;
    if (!panel.contains(focus) && !tools.ownsFocus?.(focus)) return;
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.target?.closest?.("input, select, textarea, [contenteditable]:not([contenteditable='false'])")) return;
    const command = String(event.key || '').toLowerCase();
    if (panel.contains(focus) && event.shiftKey && (command === 'backspace' || command === 'delete')) {
      const handled=command==='backspace' ? tools.removeTimeBackward?.() : tools.removeTimeForward?.();
      if (handled) event.preventDefault();
      return;
    }
    if (event.shiftKey) return;
    if (panel.contains(focus) && (command==='arrowup' || command==='arrowdown')) {
      if (tools.transposeSelectedOctave?.(command==='arrowup' ? 1 : -1)) event.preventDefault();
      return;
    }
    if (panel.contains(focus) && !event.shiftKey && (command === 'backspace' || command === 'delete')) {
      const handled = command === 'backspace' ? tools.backspace?.() : tools.deleteSelected?.();
      if (handled) event.preventDefault();
      return;
    }
    if (event.repeat) return;
    const offset = KEYBOARD_KEYS.get(String(event.key || "").toLowerCase());
    if (!Number.isFinite(offset)) return;
    if (state.baseMidi + offset - 60 > 127) return;
    event.preventDefault();
    if (tools.getCompositionMode?.() === 'rest') return;
    heldKeys.set(event.code || event.key, pressMidi(state.baseMidi + (offset - 60)));
  };
  const keyup = event => { const key = event.code || event.key; heldKeys.get(key)?.(true); heldKeys.delete(key); };
  const blur=()=>cancelAll();
  const focusChanged=event=>{const tools=window.NodevisionMIDITools;if(!panel.contains(event.target) && !tools?.ownsFocus?.(event.target))cancelAll();};
  document.addEventListener("keydown", keydown);
  document.addEventListener("keyup", keyup);
  document.addEventListener('focusin',focusChanged);window.addEventListener('blur',blur);
  const resizeObserver = typeof ResizeObserver === "function" ? new ResizeObserver(scheduleRender) : null;
  resizeObserver?.observe(panel);
  resizeObserver?.observe(keyboard);
  window.addEventListener('resize', scheduleRender);

  host.cleanup = () => {
    window.removeEventListener("nodevision-midi-entry-duration", updateDuration);
    window.removeEventListener('nodevision-midi-composition-mode', updateMode);
    window.removeEventListener('nodevision-user-preferences-changed', updateAppearance);
    window.removeEventListener('storage', storageChanged);
    window.removeEventListener('nodevision-midi-duration-method',durationMethodChanged);window.removeEventListener('nodevision-midi-timing-context',updateControls);window.removeEventListener('nodevision-midi-context-changed',editorChanged);
    document.removeEventListener("keydown", keydown);
    document.removeEventListener("keyup", keyup);
    document.removeEventListener('focusin',focusChanged);window.removeEventListener('blur',blur);cancelAll();
    resizeObserver?.disconnect?.();
    window.removeEventListener('resize', scheduleRender);
    if (resizeFrame !== null) cancelAnimationFrame(resizeFrame);
  };

  scheduleRender();
}

function button(label) {
  const el = document.createElement("button");
  el.type = "button";
  el.textContent = label;
  return el;
}
