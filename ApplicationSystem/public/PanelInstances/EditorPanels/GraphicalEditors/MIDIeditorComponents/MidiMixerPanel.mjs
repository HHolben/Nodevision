// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMixerPanel.mjs
// This module manages an editor-owned MIDI mixer panel and coordinates channel-aware program changes. It retains transient track settings independently for each document and exposes mixer state to the owning playback engine.
import { createMidiMixerState } from './MidiMixerState.mjs';
import { mixerChannelInfo, mixerTrackInfo } from './MidiMixerTracks.mjs';
import { createMixerRow } from './MidiMixerRow.mjs';
import { createMidiLibraryPanel } from './MidiLibraryPanel.mjs';
import { midiInstrumentLibraries } from './MidiInstrumentLibraries.mjs';
import { confirmWorkspace } from '../../../../ui/modals/WorkspaceDialog.mjs';

export function createMidiMixerPanel(doc, history, adapter) {
  const state = createMidiMixerState(doc);
  const panel = document.createElement('aside');
  panel.dataset.midiMixer = '';
  panel.setAttribute('aria-label', 'MIDI Instrument Mixer');
  panel.style.cssText = 'flex:0 1 auto;max-height:40%;overflow:auto;border-bottom:1px solid #888;padding:8px';
  panel.hidden = true;
  const header = document.createElement('div');
  const title = document.createElement('strong'); title.textContent = 'MIDI Instrument Mixer';
  const close = document.createElement('button'); close.type = 'button'; close.textContent = 'Close mixer';
  close.addEventListener('click', () => { panel.hidden = true; });
  header.append(title, ' ', close); panel.append(header);
  const notice = document.createElement('p');
  notice.textContent = 'Volume, mute and solo affect local playback only. Instruments use selected sample libraries or synthesized fallback. Shared channels can have conflicting program changes.';
  panel.append(notice);
  const libraryPanel = createMidiLibraryPanel(); panel.append(libraryPanel.element);
  const rowsHost = document.createElement('div'); panel.append(rowsHost);
  let rows = [];
  const actions = {
    active: adapter.active,
    state: track => state.get(track),
    selectTrack(track) { adapter.selectTrack(track); refreshState(); adapter.layersChanged?.(); },
    set(track, values) { state.set(track, values); refreshState(); },
    async assign(track, channel, program) {
      const info = mixerChannelInfo(doc, track, channel), revision = history.revision, active = adapter.active();
      if (info.shared && !await confirmWorkspace(`Channel ${channel + 1} is shared by tracks ${info.tracks.map(item => item.index + 1).join(', ')}. Changing its instrument may affect notes in those tracks. Continue?`, { title: 'Shared MIDI channel', confirmText: 'Continue' })) { refreshState(true); adapter.layersChanged?.(); return; }
      if (info.shared && (!panel.isConnected || history.revision !== revision || adapter.active() !== active || !doc.tracks.includes(track))) { refreshState(true); adapter.layersChanged?.(); return; }
      try {
        if (history.setInitialProgram(track, channel, program, adapter.selection())) adapter.changed();
      } catch (error) { adapter.error(error); }
      refreshState(true);
      adapter.layersChanged?.();
    },
  };
  function refreshState(programs = false) { rows.forEach(row => row.refresh(programs)); }
  const unsubscribeLibraries = midiInstrumentLibraries.subscribe(() => rows.forEach(row => row.refreshStatus()));
  function rebuild() {
    rowsHost.replaceChildren();
    rows = doc.tracks.map(track => createMixerRow(doc, mixerTrackInfo(doc, track), actions));
    rowsHost.append(...rows.map(row => row.element)); refreshState(true);
  }
  return {
    element: panel,
    toggle() { panel.hidden = !panel.hidden; if (!panel.hidden && !rows.length) rebuild(); },
    refresh() { refreshState(true); },
    refreshStructure() { if (rows.length) rebuild(); },
    selectTrack: actions.selectTrack,
    assign: actions.assign,
    dispose() { unsubscribeLibraries(); libraryPanel.dispose(); },
    state: { get: index => state.get(doc.tracks[index]), gain: index => state.gain(doc.tracks[index]), subscribe: listener => state.subscribe(listener), activeTrack: () => adapter.active()?.index ?? null },
  };
}
