// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Layers/WaveformAssignmentControls.mjs
// This module presents session waveform source and inert output assignment controls with explicit capability, availability, and execution status.
export function createAssignmentControls(layers, layer) {
  const box = document.createElement('fieldset'), legend = document.createElement('legend'); legend.textContent = 'Source and output assignments'; box.append(legend);
  const feedback = document.createElement('div'); feedback.setAttribute('role', 'status');
  function select(label, key) { const row = document.createElement('label'), input = document.createElement('select'); row.textContent = `${label} `; input.dataset.waveformAssignment = key; input.setAttribute('aria-label', label); row.append(input); box.append(row, document.createElement('br')); return input; }
  function option(input, value, name) { const item = document.createElement('option'); item.value = value; item.textContent = name; input.append(item); }
  const sources = layers.sources(), source = select('Source channel', 'source');
  for (const descriptor of sources) for (const channel of descriptor.channels) option(source, channel.id, `${descriptor.name} — ${channel.name}`);
  source.value = layer.source.channelId;
  source.onchange = () => { try { layers.assignSource(layer.id, layers.sourceReference(source.value)); } catch (error) { feedback.textContent = error.message; source.value = layer.source.channelId; } };
  const destinations = layers.destinations(), target = select('Output assignment', 'destination');
  for (const item of destinations) option(target, item.id, item.name);
  target.value = layer.destination.destinationId;
  target.onchange = () => { try { const item = destinations.find(d => d.id === target.value); layers.assignDestination(layer.id, { destinationId: item.id, channelId: item.channels[0]?.id ?? null }); } catch (error) { feedback.textContent = error.message; target.value = layer.destination.destinationId; } };
  const current = destinations.find(item => item.id === layer.destination.destinationId);
  if (current.channels.length) {
    const output = select('Logical output channel', 'channel'); for (const channel of current.channels) option(output, channel.id, channel.name); output.value = layer.destination.channelId;
    output.onchange = () => { try { layers.assignDestination(layer.id, { destinationId: current.id, channelId: output.value }); } catch (error) { feedback.textContent = error.message; output.value = layer.destination.channelId; } };
  }
  const status = layers.destinationStatus(layer.id), summary = document.createElement('p');
  summary.textContent = `Assignment: ${status.compatibility}; availability: ${status.availability}; execution: not implemented; authorization: ${status.authorization}.${status.conflict === 'unresolved' ? ' Shared destination conflict unresolved; mixing is not implemented.' : ''}`;
  box.append(summary, feedback); return box;
}
