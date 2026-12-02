// Nodevision/ApplicationSystem/public/PanelInstances/ControlPanels/VirtualMidiKeyboard.mjs
// This file renders a virtual MIDI keyboard control panel for sheet music entry.

import { playMidi } from "./VirtualMidiKeyboardAudio.mjs";

const WHITE_PATTERN = new Set([0, 2, 4, 5, 7, 9, 11]);
const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const KEYBOARD_KEYS = new Map([
  ["a", 60], ["w", 61], ["s", 62], ["e", 63], ["d", 64], ["f", 65],
  ["t", 66], ["g", 67], ["y", 68], ["h", 69], ["u", 70], ["j", 71], ["k", 72],
]);
const MAX_WHITE_KEY_WIDTH_CM = 2.35;
const CSS_PX_PER_CM = 96 / 2.54;
const FALLBACK_KEY_HEIGHT_PX = 96;

export async function setupPanel(panel, instanceVars = {}) {
  panel.innerHTML = "";
  Object.assign(panel.style, {
    display: "flex",
    flexDirection: "column",
    height: "100%",
    minHeight: "0",
    flex: "1 1 auto",
    boxSizing: "border-box",
    overflow: "hidden",
    padding: "8px",
    gap: "8px",
  });

  const state = {
    baseMidi: Number(instanceVars.baseMidi) || 60,
    duration: "q",
    insertOnPress: true,
  };

  const header = document.createElement("div");
  header.style.cssText = "display:flex;align-items:center;gap:8px;flex-wrap:wrap;";
  const title = document.createElement("strong");
  title.textContent = "MIDI Keyboard";
  header.appendChild(title);

  const octaveDown = button("Oct -");
  const octaveUp = button("Oct +");
  const duration = document.createElement("select");
  duration.innerHTML = "<option value='w'>Whole</option><option value='h'>Half</option><option value='q' selected>Quarter</option><option value='8'>Eighth</option><option value='16'>Sixteenth</option><option value='wd'>Dotted whole</option><option value='hd'>Dotted half</option><option value='qd'>Dotted quarter</option><option value='8d'>Dotted eighth</option><option value='16d'>Dotted sixteenth</option>";
  const mixed = document.createElement('option'); mixed.value = ''; mixed.textContent = 'Mixed or unsupported'; mixed.disabled = true; duration.prepend(mixed);
  duration.addEventListener("change", () => { state.duration = duration.value; window.NodevisionMIDITools?.setEntryDuration?.(state.duration); });
  const updateDuration = event => { if ([...duration.options].some(option => option.value === event.detail)) { if (event.detail) state.duration = event.detail; duration.value = event.detail; } };
  window.addEventListener('nodevision-midi-entry-duration', updateDuration);
  updateDuration({ detail:window.NodevisionMIDITools?.getEntryDuration?.() ?? 'q' });

  const insertLabel = document.createElement("label");
  insertLabel.style.cssText = "display:flex;align-items:center;gap:4px;font:12px sans-serif;";
  const insertToggle = document.createElement("input");
  insertToggle.type = "checkbox";
  insertToggle.checked = true;
  insertToggle.addEventListener("change", () => { state.insertOnPress = insertToggle.checked; });
  insertLabel.append(insertToggle, document.createTextNode("Insert"));

  const rest = button('Rest'); rest.dataset.midiCommand = 'rest';
  rest.addEventListener('click', () => { if (state.insertOnPress) window.NodevisionMIDITools?.insertRest?.(); });
  header.append(octaveDown, octaveUp, duration, insertLabel, rest);
  const backspace = button('Backspace'), deleteNotes = button('Delete');
  backspace.dataset.midiCommand = 'backspace'; deleteNotes.dataset.midiCommand = 'delete';
  backspace.style.marginLeft = 'auto';
  backspace.addEventListener('click', () => window.NodevisionMIDITools?.backspace?.());
  deleteNotes.addEventListener('click', () => window.NodevisionMIDITools?.deleteSelected?.());
  header.append(backspace, deleteNotes);
  panel.appendChild(header);

  const status = document.createElement("div");
  status.style.cssText = "min-height:18px;font:12px monospace;color:#555;";
  panel.appendChild(status);

  const keyboard = document.createElement("div");
  keyboard.style.cssText = "position:relative;flex:1 1 auto;min-height:0;overflow:hidden;border:1px solid #b8b8b8;background:#d9d9d9;padding:8px;box-sizing:border-box;";
  panel.appendChild(keyboard);
  let resizeFrame = null;
  const heldKeys = new Map();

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
      render();
    });
  }

  // Rebuild keys for the current octave range and available panel geometry.
  function render() {
    if ((keyboard.clientWidth || 0) <= 0 || (keyboard.clientHeight || 0) <= 0) return;
    keyboard.innerHTML = "";
    const whiteKeys = [];
    for (let midi = state.baseMidi; midi < state.baseMidi + 25; midi += 1) {
      if (WHITE_PATTERN.has(midi % 12)) whiteKeys.push(midi);
    }

    const whiteWidth = calculateWhiteKeyWidth(keyboard, whiteKeys.length);
    const keyHeight = calculateKeyHeight(keyboard);
    const blackHeight = Math.max(8, Math.floor(keyHeight * 0.62));
    const blackWidth = Math.max(14, whiteWidth * 0.62);
    const whiteRow = document.createElement("div");
    whiteRow.style.cssText = `display:flex;height:${keyHeight}px;position:relative;width:${whiteWidth * whiteKeys.length}px;`;
    keyboard.appendChild(whiteRow);

    whiteKeys.forEach((midi) => {
      const key = button(noteName(midi));
      key.dataset.midi = String(midi);
      key.style.cssText = "width:" + whiteWidth + "px;height:" + keyHeight + "px;border:1px solid #777;box-sizing:border-box;background:#fff;color:#111;display:flex;align-items:flex-end;justify-content:center;padding-bottom:" + Math.min(8, Math.max(2, keyHeight * 0.08)) + "px;font:12px sans-serif;flex:0 0 " + whiteWidth + "px;";
      bindPreview(key, midi);
      whiteRow.appendChild(key);
    });

    for (let midi = state.baseMidi; midi < state.baseMidi + 25; midi += 1) {
      if (WHITE_PATTERN.has(midi % 12)) continue;
      const previousWhite = whiteKeys.filter((keyMidi) => keyMidi < midi).length;
      if (!previousWhite) continue;
      const black = button(noteName(midi));
      black.dataset.midi = String(midi);
      black.style.cssText = "position:absolute;left:" + (previousWhite * whiteWidth - blackWidth / 2) + "px;top:8px;width:" + blackWidth + "px;height:" + blackHeight + "px;border:1px solid #111;box-sizing:border-box;background:#111;color:#fff;z-index:2;font:10px sans-serif;display:flex;align-items:flex-end;justify-content:center;padding-bottom:" + Math.min(6, Math.max(1, blackHeight * 0.08)) + "px;";
      bindPreview(black, midi);
      keyboard.appendChild(black);
    }
  }

  function pressMidi(midi) {
    const tools = window.NodevisionMIDITools;
    const release = tools?.preview ? tools.preview(midi) : (playMidi(midi), null);
    if (state.insertOnPress && typeof tools?.insertMidiNote === "function") {
      tools.insertMidiNote(midi, state.duration);
      status.textContent = `Inserted ${noteName(midi)} (${midi}).`;
    } else {
      status.textContent = `Played ${noteName(midi)} (${midi}).`;
    }
    return release;
  }

  octaveDown.addEventListener("click", () => {
    state.baseMidi = Math.max(24, state.baseMidi - 12);
    scheduleRender();
  });
  octaveUp.addEventListener("click", () => {
    state.baseMidi = Math.min(84, state.baseMidi + 12);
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
    event.preventDefault();
    heldKeys.set(event.code || event.key, pressMidi(state.baseMidi + (offset - 60)));
  };
  const keyup = event => { const key = event.code || event.key; heldKeys.get(key)?.(); heldKeys.delete(key); };
  document.addEventListener("keydown", keydown);
  document.addEventListener("keyup", keyup);
  const resizeObserver = typeof ResizeObserver === "function" ? new ResizeObserver(scheduleRender) : null;
  resizeObserver?.observe(panel);
  resizeObserver?.observe(keyboard);

  panel.cleanup = () => {
    window.removeEventListener("nodevision-midi-entry-duration", updateDuration);
    document.removeEventListener("keydown", keydown);
    document.removeEventListener("keyup", keyup);
    for (const release of heldKeys.values()) release?.();
    heldKeys.clear();
    resizeObserver?.disconnect?.();
    if (resizeFrame !== null) cancelAnimationFrame(resizeFrame);
  };

  scheduleRender();
}

function calculateWhiteKeyWidth(keyboard, whiteKeyCount) {
  const styles = window.getComputedStyle?.(keyboard);
  const padding = (Number.parseFloat(styles?.paddingLeft) || 0) + (Number.parseFloat(styles?.paddingRight) || 0);
  const available = Math.max(0, (keyboard.clientWidth || 0) - padding);
  const maxWidth = MAX_WHITE_KEY_WIDTH_CM * CSS_PX_PER_CM;
  if (!whiteKeyCount || available <= 0) return maxWidth;
  return Math.min(maxWidth, available / whiteKeyCount);
}

function calculateKeyHeight(keyboard) {
  const styles = window.getComputedStyle?.(keyboard);
  const padding = (Number.parseFloat(styles?.paddingTop) || 0) + (Number.parseFloat(styles?.paddingBottom) || 0);
  const available = Math.max(0, (keyboard.clientHeight || 0) - padding);
  return available > 0 ? available : FALLBACK_KEY_HEIGHT_PX;
}

function button(label) {
  const el = document.createElement("button");
  el.type = "button";
  el.textContent = label;
  return el;
}

function noteName(midi) {
  const note = Math.max(0, Math.min(127, Math.round(Number(midi) || 60)));
  return `${NOTE_NAMES[note % 12]}${Math.floor(note / 12) - 1}`;
}
