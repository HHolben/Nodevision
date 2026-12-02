// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiSystemNavigation.mjs
// This module resolves canonical ticks and measure numbers to shared score systems without changing the document. Binary searches keep distant navigation independent of the number of preceding systems.
export function systemForTick(systems, tick) {
  if (!Number.isFinite(tick) || !systems.length) return -1;
  let low = 0, high = systems.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (systems[mid].end <= tick) low = mid + 1; else high = mid;
  }
  return low < systems.length && systems[low].start <= tick ? low : -1;
}
export function systemForMeasure(systems, number) {
  if (!Number.isSafeInteger(number) || number < 1) return -1;
  let low = 0, high = systems.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (systems[mid].measures.at(-1).number < number) low = mid + 1; else high = mid;
  }
  return low < systems.length && systems[low].measures[0].number <= number ? low : -1;
}
