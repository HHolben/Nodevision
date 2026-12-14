// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Layers/WaveformRecordingInputs.mjs
// This module renders recording input choices from the owning WAV editor's selection model without starting acquisition or accessing protected devices.
export function renderWaveformRecordingInputs(host, selection) {
  const group = document.createElement('fieldset'), legend = document.createElement('legend');
  legend.textContent = 'Recording inputs'; group.append(legend);
  const state = selection.snapshot(), radioGroup = `wav-source-${crypto.randomUUID()}`;
  for (const source of selection.sources()) {
    const label = document.createElement('label'), radio = document.createElement('input');
    radio.type = 'radio'; radio.name = radioGroup; radio.value = source.id; radio.checked = state.source === source.id; radio.disabled = state.locked || (source.availability !== 'available' && !(source.discoveryOnly && source.endpointKind === 'audioinput' && source.availability === 'needs-enrollment'));
    radio.dataset.wavSource = source.id; radio.addEventListener('change', () => selection.select(source.id));
    label.append(radio, document.createTextNode(`${source.name} — ${source.availability}`)); group.append(label);
    if (radio.checked) for (const [index, channel] of source.channels.entries()) {
      const child = document.createElement('label'), input = document.createElement('input');
      input.type = 'checkbox'; input.checked = state.channels.includes(index); input.disabled = state.locked; input.dataset.wavInputChannel = String(index);
      input.addEventListener('change', () => { const next = new Set(selection.snapshot().channels); input.checked ? next.add(index) : next.delete(index); if (!next.size) { input.checked = true; return; } selection.selectChannels([...next]); });
      child.style.marginLeft = '1.5em'; child.append(input, document.createTextNode(channel)); group.append(child);
    }
  }
  const notice = document.createElement('p'); notice.textContent = 'Browser microphone discovery does not authorize recording. Physical recording requires a separately authorized acquisition service.'; group.append(notice); host.append(group);
}
