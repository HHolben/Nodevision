// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/WavRecordingControls.mjs
// This module creates explicitly simulated WAV recording controls and reports user actions to the owning editor controller.

export function createWavRecordingControls(panel, recordButton, actions) {
  const box = document.createElement('fieldset'); box.hidden = true; box.dataset.wavRecording = 'controls';
  const legend = document.createElement('legend'); legend.textContent = 'Simulated signal recording'; box.appendChild(legend);
  const fields = {};
  function field(key, label, type, value, choices) {
    const wrap = document.createElement('label'); wrap.textContent = `${label} `;
    const input = document.createElement(choices ? 'select' : 'input'); input.dataset.wavField = key;
    if (choices) for (const [v, text] of choices) { const option = document.createElement('option'); option.value = v; option.textContent = text; input.appendChild(option); }
    else { input.type = type; input.step = 'any'; }
    input.value = value; wrap.appendChild(input); box.appendChild(wrap); fields[key] = input;
  }
  field('shape', 'Source', '', 'sine', [['sine', 'Simulated sine'], ['square', 'Simulated square'], ['silence', 'Simulated silence'], ['constant', 'Simulated constant']]);
  field('frequency', 'Frequency (Hz)', 'number', '440'); field('amplitude', 'Amplitude', 'number', '0.5');
  field('rate', 'Sample rate (Hz)', 'number', '48000'); field('channels', 'Input channels', 'number', '1');
  field('duration', 'Duration (seconds)', 'number', '1');
  field('mode', 'Mode', '', 'overwrite', [['overwrite', 'Overwrite'], ['append', 'Append']]);
  field('start', 'Start (seconds)', 'number', '0'); field('destination', 'First destination channel', 'number', '1');
  const info = document.createElement('div'); info.dataset.wavRecording = 'status'; info.textContent = 'Choose simulated settings and start.'; box.appendChild(info);
  const buttons = {};
  for (const [id, text] of [['start', 'Start simulated recording'], ['stop', 'Stop'], ['apply', 'Apply recording'], ['cancel', 'Discard recording'], ['undo', 'Undo recording'], ['redo', 'Redo recording']]) {
    const button = document.createElement('button'); button.type = 'button'; button.dataset.wavAction = id; button.textContent = text; button.addEventListener('click', () => actions[id](fields)); box.appendChild(button); buttons[id] = button;
  }
  panel.appendChild(box);
  recordButton.addEventListener('click', () => { box.hidden = !box.hidden; if (!box.hidden) actions.open(fields); });
  return { fields, info, buttons, setStatus(text) { info.textContent = text; },
    setState(state) { for (const input of Object.values(fields)) input.disabled = state !== 'idle'; buttons.start.disabled = state !== 'idle'; buttons.stop.disabled = state !== 'recording'; buttons.apply.disabled = state !== 'review'; buttons.cancel.disabled = !['recording', 'review'].includes(state); buttons.undo.disabled = buttons.redo.disabled = state !== 'idle'; },
    dispose() { box.remove(); } };
}
