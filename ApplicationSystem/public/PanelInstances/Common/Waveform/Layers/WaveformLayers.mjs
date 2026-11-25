// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Layers/WaveformLayers.mjs
// This module owns transient waveform layer presentation and validates references to channels in one immutable waveform document without copying samples.
import { createWaveformSourceCatalog } from './WaveformSourceCatalog.mjs';
import { NO_OUTPUT, listWaveformDestinations, validateDestination, describeDestination } from './WaveformDestinations.mjs';
import { identityTransform, validateTransform, createTransformedSignal } from './WaveformTransform.mjs';
const palette = ['#48d14f', '#ffb454', '#63b3ff', '#ff6eaa', '#d29bff', '#ffe066'];
export function createWaveformLayers(document) {
  if (!document || !Array.isArray(document.channels) || !document.channels.length || !document.id) throw new TypeError('Waveform document required');
  let nextId = 1, selected = null; const layers = [], listeners = new Set();
  const catalog = createWaveformSourceCatalog(document);
  const source = ref => catalog.resolve(ref);
  function find(id) { const layer = layers.find(item => item.id === id); if (!layer) throw new Error('Unknown waveform layer'); return layer; }
  function changed(kind = 'visual') { for (const fn of listeners) fn({ kind }); }
  function create(ref, { name, color, visible = true, transform = identityTransform } = {}) {
    const channel = source(ref), id = `layer-${nextId++}`;
    if (name !== undefined && (typeof name !== 'string' || !name.trim())) throw new Error('Invalid layer name');
    if (color !== undefined && !/^#[0-9a-f]{6}$/i.test(color)) throw new Error('Invalid layer color');
    const layer = { id, name: name ?? channel.name, color: color ?? palette[(nextId - 2) % palette.length], visible: Boolean(visible), transform: validateTransform(channel, transform), source: catalog.reference(ref.channelId), destination: NO_OUTPUT };
    layers.push(layer); if (!selected) selected = id; changed(); return id;
  }
  for (const channel of document.channels) create(catalog.reference(channel.id));
  return {
    get document() { return document; }, list: () => layers.map(layer => ({ ...layer })), selected: () => selected, resolve: source,
    sources: () => catalog.list(), sourceReference: id => catalog.reference(id), destinations: listWaveformDestinations,
    assignSource(id, ref) { const layer = find(id), old = source(layer.source), next = source(ref); if (old.calibration.unit !== next.calibration.unit && (layer.transform.signalOffset !== 0 || layer.transform.displayOffset !== 0)) throw new Error('Reset offsets before assigning a source with different units'); validateTransform(next, layer.transform); layer.source = catalog.reference(ref.channelId); changed('source'); },
    assignDestination(id, ref) { const layer = find(id); layer.destination = validateDestination(ref); changed('destination'); },
    destinationStatus(id) { const layer = find(id); return describeDestination(layer.destination, createTransformedSignal(source(layer.source), layer.source, layer.transform), layers, id); },
    dispose() { catalog.dispose(); layers.length = 0; listeners.clear(); selected = null; document = null; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }, create,
    transform(id, patch) { const layer = find(id); const next = validateTransform(source(layer.source), { ...layer.transform, ...patch }); layer.transform = next; changed(); },
    resetTransform(id) { const layer = find(id); layer.transform = validateTransform(source(layer.source), identityTransform); changed(); },
    signal(id) { const layer = find(id); return createTransformedSignal(source(layer.source), layer.source, layer.transform); },
    select(id) { find(id); selected = id; changed(); },
    rename(id, name) { if (typeof name !== 'string' || !name.trim()) throw new Error('Invalid layer name'); find(id).name = name.trim(); changed(); },
    color(id, color) { if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error('Invalid layer color'); find(id).color = color; changed(); },
    visibility(id, value) { find(id).visible = Boolean(value); changed(); },
    move(id, delta) { const i = layers.indexOf(find(id)); if (![1, -1].includes(delta)) throw new Error('Invalid layer move'); const j = i + delta; if (j < 0 || j >= layers.length) return; [layers[i], layers[j]] = [layers[j], layers[i]]; changed(); },
    duplicate(id) { const layer = find(id); return create(layer.source, { name: `${layer.name} copy`, color: layer.color, visible: layer.visible, transform: layer.transform }); },
    remove(id) { const i = layers.indexOf(find(id)); layers.splice(i, 1); if (selected === id) selected = layers[Math.min(i, layers.length - 1)]?.id ?? null; changed(); },
  };
}
