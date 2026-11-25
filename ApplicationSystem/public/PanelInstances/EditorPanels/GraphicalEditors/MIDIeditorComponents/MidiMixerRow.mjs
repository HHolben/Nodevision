// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMixerRow.mjs
// This module constructs one accessible MIDI mixer track row and its channel-specific instrument controls. It delegates editing and transient mixer state changes to the owning editor instance.
import { MIDI_INSTRUMENTS, instrumentForProgram } from './MidiInstruments.mjs';
import { mixerChannelInfo } from './MidiMixerTracks.mjs';
import { midiInstrumentLibraries } from './MidiInstrumentLibraries.mjs';

export function createMixerRow(doc, info, actions) {
  const { track, name, channels } = info;
  const row = document.createElement('section');
  row.dataset.midiMixerTrack = String(track.index);
  row.style.cssText = 'border:1px solid #aaa;padding:6px;margin:4px 0;display:flex;gap:8px;align-items:center;flex-wrap:wrap';
  const selectTrack = document.createElement('button');
  selectTrack.type = 'button';
  selectTrack.textContent = `Track ${track.index + 1}${name ? ` — ${name}` : ''}`;
  selectTrack.addEventListener('click', () => actions.selectTrack(track));
  row.append(selectTrack);
  const programControls = [];
  for (const channel of channels) {
    const info = mixerChannelInfo(doc, track, channel);
    const label = document.createElement('label');
    label.textContent = `Ch ${channel + 1}${info.shared ? ' (shared)' : ''} `;
    const select = document.createElement('select');
    select.dataset.midiMixerChannel = String(channel);
    select.setAttribute('aria-label', `Track ${track.index + 1} channel ${channel + 1} instrument`);
    if (channel === 9) {
      select.add(new Option('Percussion (channel 10)', ''));
      select.disabled = true;
      label.title = 'General MIDI channel 10 is reserved for percussion.';
    } else {
      for (const instrument of MIDI_INSTRUMENTS) select.add(new Option(instrument.name, String(instrument.programByte)));
      select.title = 'Initial channel program; later program changes remain in the MIDI file.';
      programControls.push({ channel, select });
      select.addEventListener('change', () => actions.assign(track, channel, Number(select.value)));
    }
    label.append(select); row.append(label);
  }
  if (!channels.length) row.append(document.createTextNode('No MIDI channel events'));
  const volumeLabel = document.createElement('label');
  volumeLabel.textContent = 'Volume ';
  const slider = document.createElement('input'), value = document.createElement('output');
  slider.type = 'range'; slider.min = '0'; slider.max = '127';
  slider.setAttribute('aria-label', `Track ${track.index + 1} volume`);
  slider.addEventListener('input', () => { actions.set(track, { volume: Number(slider.value) }); value.value = slider.value; });
  volumeLabel.append(slider, value); row.append(volumeLabel);
  const buttons = ['mute', 'solo'].map(key => {
    const button = document.createElement('button');
    button.type = 'button'; button.textContent = key === 'mute' ? 'Mute' : 'Solo';
    button.setAttribute('aria-label', `Track ${track.index + 1} ${key}`);
    button.addEventListener('click', () => actions.set(track, { [key]: !actions.state(track)[key] }));
    row.append(button); return button;
  });
  row.addEventListener('click', event => { if (!event.target.closest('button, input, select')) actions.selectTrack(track); });
  // Reflect sample-library availability without changing the MIDI document.
  function refreshStatus() {
    for (const { select } of programControls) select.title = `Initial channel program; ${midiInstrumentLibraries.status(Number(select.value))}. Later program changes remain in the MIDI file.`;
  }
  return { element: row, refreshStatus, refresh(programs = false) {
    const state = actions.state(track);
    for (const { channel, select } of programs ? programControls : []) {
      const program = mixerChannelInfo(doc, track, channel).program;
      select.querySelector('[data-unsupported]')?.remove();
      if (!instrumentForProgram(program)) {
        const option = new Option(`Program ${program + 1} (unsupported sound)`, String(program));
        option.dataset.unsupported = ''; select.add(option, 0);
      }
      select.value = String(program);
    }
    slider.value = value.value = String(state.volume);
    buttons.forEach((button, index) => {
      const pressed = state[index ? 'solo' : 'mute'];
      button.setAttribute('aria-pressed', String(pressed));
      button.style.background = pressed ? '#704214' : '';
      button.style.color = pressed ? '#fff' : '';
    });
    selectTrack.setAttribute('aria-pressed', String(actions.active() === track));
    if (programs) refreshStatus();
  } };
}
