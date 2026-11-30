// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiLayersContext.mjs
// This module adapts canonical MIDI tracks to Nodevision's shared Layers panel surface. It exposes channel-specific instrument controls and delegates all track operations to the owning MIDI editor instance.
import { appendMidiVerseLayers } from './MidiVerseLayers.mjs';
import { CLEF_OPTIONS, CLEFS, trackClef } from './MidiClefs.mjs';
import { createLayerWrapper, createLayerRow } from '../../../Common/Layers/LayerPanelElements.mjs';
import { MIDI_INSTRUMENTS, instrumentForProgram } from './MidiInstruments.mjs';
import { mixerChannelInfo, mixerTrackInfo } from './MidiMixerTracks.mjs';
import { midiInstrumentLibraries } from './MidiInstrumentLibraries.mjs';

export function createMidiLayersContext(doc, actions) {
  const hosts = new Set();
  function render(host) {
    host.replaceChildren();
    for (const track of doc.tracks) {
      const info = mixerTrackInfo(doc, track), wrapper = createLayerWrapper({ active: actions.active() === track });
      wrapper.dataset.midiLayerTrack = String(track.index);
      const controls = createLayerRow({ name: `Track ${track.index + 1}${info.name ? ` — ${info.name}` : ''}`,
        visible: actions.visible(track), onToggleVisible: () => actions.setVisible(track, !actions.visible(track)),
        onSelect: () => actions.select(track), onRename: () => actions.rename(track),
        onDelete: () => actions.remove(track), deleteDisabled: doc.tracks.length === 1 });
      controls.expandBtn.remove(); controls.upBtn.remove(); controls.downBtn.remove();
      controls.row.style.gridTemplateColumns = '52px 1fr auto auto';
      controls.nameBtn.ondblclick = () => actions.rename(track);
      wrapper.append(controls.row);
      const clef = document.createElement('select');
      clef.setAttribute('aria-label', `Track ${track.index + 1} clef`);
      clef.dataset.midiLayerClef = String(track.index);
      for (const id of CLEF_OPTIONS) clef.add(new Option(id === 'auto' ? 'Automatic' : CLEFS[id].name, id));
      clef.value = trackClef(track); clef.onchange = () => actions.setClef(track, clef.value);
      wrapper.append(clef);
      if (actions.lyricsVisible && actions.setLyricsVisible) {
        const label=document.createElement('label'), checkbox=document.createElement('input');
        checkbox.type='checkbox'; checkbox.checked=actions.lyricsVisible(track);
        checkbox.dataset.midiLyricsVisibility=String(track.index); checkbox.setAttribute('aria-label',`Track ${track.index+1} lyrics visible`);
        checkbox.onchange=()=>actions.setLyricsVisible(track,checkbox.checked);
        label.append(checkbox,document.createTextNode(' Lyrics')); wrapper.append(label);
      }
      if (actions.activeVerse) appendMidiVerseLayers(wrapper, track, actions);
      for (const channel of info.channels) {
        const state = mixerChannelInfo(doc, track, channel), label = document.createElement('label');
        label.style.cssText = 'display:flex;gap:4px;align-items:center;padding:3px 5px;font:12px sans-serif';
        label.textContent = `Channel ${channel + 1}${state.shared ? ' (shared)' : ''} `;
        const select = document.createElement('select'); select.dataset.midiLayerChannel = String(channel);
        select.setAttribute('aria-label', `Track ${track.index + 1} channel ${channel + 1} instrument`);
        if (channel === 9) { select.add(new Option('Percussion (channel 10)', '')); select.disabled = true; }
        else {
          if (!instrumentForProgram(state.program)) select.add(new Option(`Program ${state.program + 1} (unsupported sound)`, String(state.program)));
          for (const instrument of MIDI_INSTRUMENTS) select.add(new Option(instrument.name, String(instrument.programByte)));
          select.value = String(state.program);
          select.title = midiInstrumentLibraries.status(state.program);
          select.onchange = () => actions.assign(track, channel, Number(select.value));
        }
        label.append(select); wrapper.append(label);
      }
      host.append(wrapper);
    }
    const add = document.createElement('button'); add.type = 'button'; add.textContent = '+ Add Track';
    add.dataset.midiAddTrack = ''; add.onclick = () => actions.add(); host.append(add);
  }
  const unsubscribeLibraries = midiInstrumentLibraries.subscribe(() => {
    for (const host of hosts) for (const select of host.querySelectorAll('[data-midi-layer-channel]:not(:disabled)')) select.title = midiInstrumentLibraries.status(Number(select.value));
  });
  return {
    id: 'midi', title: 'Layers — MIDI',
    attachHost(host) { hosts.add(host); render(host); return () => { hosts.delete(host); host.replaceChildren(); }; },
    refresh() { for (const host of hosts) render(host); },
    dispose() { unsubscribeLibraries(); hosts.clear(); },
  };
}
