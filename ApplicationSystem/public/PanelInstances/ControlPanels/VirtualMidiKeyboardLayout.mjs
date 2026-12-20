// Nodevision/ApplicationSystem/public/PanelInstances/ControlPanels/VirtualMidiKeyboardLayout.mjs
// This module calculates the visible MIDI piano keys from the available CSS width. It uses the CSS reference pixel to approximate a physical white key while preserving the selected starting pitch during resizing.

const WHITE = new Set([0, 2, 4, 5, 7, 9, 11]);
// CSS defines 96 px per inch; real displays and browser zoom need not match that physical size.
export const MAX_WHITE_KEY_WIDTH = 2.35 * 96 / 2.54;
const INITIAL_WHITE_KEYS = 15;

export function keyboardLayout(baseMidi, availableWidth) {
  const start = Math.max(0, Math.min(120, Math.trunc(Number(baseMidi) || 0)));
  const available = Math.max(0, Number(availableWidth) || 0);
  const allWhite = [];
  for (let midi = start; midi <= 127; midi++) if (WHITE.has(midi % 12)) allWhite.push(midi);
  const count = Math.min(allWhite.length, Math.max(INITIAL_WHITE_KEYS, Math.ceil(available / MAX_WHITE_KEY_WIDTH) - 2));
  const whiteKeys = allWhite.slice(0, count);
  const whiteWidth = Math.min(MAX_WHITE_KEY_WIDTH, available / (whiteKeys.length + 2));
  const blackKeys = [];
  for (let i = 0; i + 1 < whiteKeys.length; i++) {
    if (whiteKeys[i + 1] - whiteKeys[i] === 2) blackKeys.push({ midi: whiteKeys[i] + 1, after: i + 1 });
  }
  return { whiteKeys, blackKeys, whiteWidth };
}
