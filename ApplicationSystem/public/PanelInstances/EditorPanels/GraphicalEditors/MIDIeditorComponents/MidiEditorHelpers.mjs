// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorHelpers.mjs
// This module contains stateless MIDI editor calculations and score geometry helpers. It converts note values, measures selection rectangles, and handles basic preview timing without retaining editor instance state.

const NOTE_NAMES = ["c", "c#", "d", "d#", "e", "f", "f#", "g", "g#", "a", "a#", "b"];

export function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function midiToVexKey(midi) {
  const n = Math.max(0, Math.min(127, Math.round(midi)));
  const name = NOTE_NAMES[n % 12];
  const oct = Math.floor(n / 12) - 1;
  return `${name}/${oct}`;
}

export function midiFromY(baseMidi, deltaY) {
  // ~6px per semitone keeps dragging stable while still responsive.
  const deltaSemitones = Math.round((-deltaY) / 6);
  return Math.max(24, Math.min(96, baseMidi + deltaSemitones));
}

export function rectangleIntersects(a, b) {
  return a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y;
}

export function makeMarqueeElement() {
  const el = document.createElement("div");
  el.style.cssText = "position:absolute;border:1px solid #2b6cb0;background:rgba(43,108,176,0.14);pointer-events:none;z-index:5;";
  return el;
}

export function updateMarqueeElement(state, localX, localY) {
  const x = Math.min(state.startX, localX);
  const y = Math.min(state.startY, localY);
  const w = Math.abs(localX - state.startX);
  const h = Math.abs(localY - state.startY);
  Object.assign(state.el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  return { x, y, w, h };
}

export function vexBoundingBoxToObject(bb) {
  if (!bb) return null;
  const x = typeof bb.getX === "function" ? bb.getX() : bb.x;
  const y = typeof bb.getY === "function" ? bb.getY() : bb.y;
  const w = typeof bb.getW === "function" ? bb.getW() : bb.w;
  const h = typeof bb.getH === "function" ? bb.getH() : bb.h;
  if (![x, y, w, h].every((v) => Number.isFinite(Number(v)))) return null;
  return { x: Number(x), y: Number(y), w: Number(w), h: Number(h) };
}

export function midiToFrequency(midi) {
  const m = clampNumber(midi, 0, 127, 60);
  return 440 * Math.pow(2, (m - 69) / 12);
}

export function durationToBeats(duration) {
  if (!duration) return 1;
  if (duration === "w") return 4;
  if (duration === "h") return 2;
  if (duration === "q") return 1;
  if (duration === "8") return 0.5;
  return 1;
}
