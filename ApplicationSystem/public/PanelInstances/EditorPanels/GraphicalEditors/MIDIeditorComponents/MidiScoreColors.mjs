// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiScoreColors.mjs
// This module associates rendered score noteheads with MIDI pitches and applies the virtual keyboard's appearance preference to them. It changes only SVG presentation and keeps individual chord tones independently identifiable.
import { midiPitchColor } from '../../../ControlPanels/MidiKeyboardAppearance.mjs';

export function tagScoreNotehead(note, index, pitch) {
  const head=note?.noteHeads?.[index];
  const element=head?.getSVGElement?.() || note?.getSVGElement?.()?.querySelectorAll?.('.vf-notehead')?.[index];
  if (element && Number.isFinite(pitch)) element.setAttribute('data-midi-score-pitch',String(pitch));
}
export function applyMidiScoreColors(host, appearance) {
  if (!host?.querySelectorAll) return;
  for (const head of host.querySelectorAll('[data-midi-score-pitch]')) {
    const color=appearance?.scheme && appearance.scheme!=='traditional' ? midiPitchColor(Number(head.dataset.midiScorePitch),appearance) : '';
    for (const glyph of head.querySelectorAll(':scope > text, :scope > path')) glyph.style.fill=color;
  }
}
