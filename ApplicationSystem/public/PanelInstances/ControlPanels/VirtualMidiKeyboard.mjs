// Nodevision/ApplicationSystem/public/PanelInstances/ControlPanels/VirtualMidiKeyboard.mjs
// This file renders a virtual MIDI keyboard control panel for sheet music entry.

import { playMidi } from "./VirtualMidiKeyboardAudio.mjs";
import { noteName, renderMidiPiano, applyMidiPianoAppearance } from './VirtualMidiPiano.mjs';
import { readMidiAppearance, normalizeMidiAppearance, MIDI_APPEARANCE_KEY, USER_PREFERENCES_KEY } from './MidiKeyboardAppearance.mjs';
import { createMidiDurationToolbar, renderDurationNotation } from './MidiDurationToolbar.mjs';
import { dispatchNodevisionCommand } from '../../Commands/NodevisionCommandDispatcher.mjs';

const KEYBOARD_KEYS = new Map([
  ["a", 60], ["w", 61], ["s", 62], ["e", 63], ["d", 64], ["f", 65],
  ["t", 66], ["g", 67], ["y", 68], ["h", 69], ["u", 70], ["j", 71], ["k", 72],
]);

export async function setupPanel(panel, instanceVars = {}) {
  panel.innerHTML = "";
  Object.assign(panel.style, {
    display: "flex",
    flexDirection: "column",
    height: "100%",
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
  keyboard.style.cssText = "position:relative;flex:1 0 56px;min-height:56px;overflow:hidden;border:1px solid #b8b8b8;background:#d9d9d9;padding:0 8px;box-sizing:border-box;";
  panel.appendChild(keyboard);
  let resizeFrame = null;
  const heldKeys = new Map();
  const sounding = new Set();
  const soundingPitches = new Map();
  let appearance = readMidiAppearance();
  let displayedDuration = window.NodevisionMIDITools?.getEntryDuration?.() ?? 'q';
  let displayedMode = window.NodevisionMIDITools?.getCompositionMode?.() ?? 'note';
  const modeIcons = {note:renderDurationNotation('q','note'),rest:renderDurationNotation('q','rest')};
  for (const icon of Object.values(modeIcons)) { icon.style.width = '32px'; icon.style.height = '32px'; icon.firstChild.style.cssText = 'width:32px;height:32px;'; }
  function updateControls() {
    toolbar.update(displayedDuration, displayedMode);
    modeButton.replaceChildren(modeIcons[displayedMode], document.createTextNode(displayedMode === 'rest' ? 'Rest mode' : 'Note mode'));
    modeButton.setAttribute('aria-label', displayedMode === 'rest' ? 'Rest mode; switch to note mode' : 'Note mode; switch to rest mode');
    modeButton.setAttribute('aria-pressed', String(displayedMode === 'rest'));
    modeButton.title = displayedMode === 'rest' ? 'Switch to Note mode' : 'Switch to Rest mode';
  }
  const updateDuration = event => { displayedDuration = event.detail; updateControls(); };
  const updateMode = event => {
    if (!['note','rest'].includes(event.detail) || displayedMode === event.detail) return;
    displayedMode = event.detail;
    if (displayedMode === 'rest') { for (const release of sounding) release(); sounding.clear(); heldKeys.clear(); }
    updateControls(); applyMidiPianoAppearance(keyboard, displayedMode, appearance);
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
  updateControls();

  // Track pointer-held previews and release them when the gesture ends.
  function bindPreview(key, midi) {
    let release = null;
    key.addEventListener('pointerdown', event => { key.setPointerCapture?.(event.pointerId); release?.(); release = pressMidi(midi); });
    const finish = () => { release?.(); release = null; };
    key.addEventListener('pointerup', finish);
    key.addEventListener('pointercancel', finish);
    key.addEventListener('lostpointercapture', finish);
  }

  function scheduleRender() {
    if (resizeFrame !== null) cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = null;
      renderMidiPiano(keyboard, state.baseMidi, displayedMode, octaveDown, octaveUp, bindPreview, appearance);
      for (const midi of soundingPitches.keys()) keyboard.querySelector(`[data-midi="${midi}"]`)?.setAttribute('data-midi-sounding','true');
    });
  }

  function pressMidi(midi) {
    const tools = window.NodevisionMIDITools;
    if (tools?.getCompositionMode?.() === 'rest') return null;
    const stop = tools?.preview ? tools.preview(midi) : (playMidi(midi), null);
    soundingPitches.set(midi,(soundingPitches.get(midi)||0)+1);
    keyboard.querySelector(`[data-midi="${midi}"]`)?.setAttribute('data-midi-sounding','true');
    const release = () => {
      if (!sounding.delete(release)) return;
      const count=(soundingPitches.get(midi)||1)-1;
      if (count) soundingPitches.set(midi,count); else { soundingPitches.delete(midi); keyboard.querySelector(`[data-midi="${midi}"]`)?.removeAttribute('data-midi-sounding'); }
      stop?.();
    };
    sounding.add(release);
    if (typeof tools?.insertMidiNote === "function") {
      tools.insertMidiNote(midi);
      status.textContent = `Inserted ${noteName(midi)} (${midi}).`;
    } else {
      status.textContent = `Played ${noteName(midi)} (${midi}).`;
    }
    return release;
  }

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
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.target?.closest?.("input, select, textarea, [contenteditable]:not([contenteditable='false'])")) return;
    const command = String(event.key || '').toLowerCase();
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
  const keyup = event => { const key = event.code || event.key; heldKeys.get(key)?.(); heldKeys.delete(key); };
  document.addEventListener("keydown", keydown);
  document.addEventListener("keyup", keyup);
  const resizeObserver = typeof ResizeObserver === "function" ? new ResizeObserver(scheduleRender) : null;
  resizeObserver?.observe(panel);
  resizeObserver?.observe(keyboard);
  window.addEventListener('resize', scheduleRender);

  panel.cleanup = () => {
    window.removeEventListener("nodevision-midi-entry-duration", updateDuration);
    window.removeEventListener('nodevision-midi-composition-mode', updateMode);
    window.removeEventListener('nodevision-user-preferences-changed', updateAppearance);
    window.removeEventListener('storage', storageChanged);
    document.removeEventListener("keydown", keydown);
    document.removeEventListener("keyup", keyup);
    for (const release of heldKeys.values()) release?.();
    heldKeys.clear();
    for (const release of sounding) release();
    sounding.clear();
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
