// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/ImageryLayerControls.mjs
// This module manages persisted World Map imagery visibility, opacity, order and removal through the existing terrain authoring bridge.

import { validateWorldMap } from './Definition.mjs';

export function appendImageryLayerControls({host, terrain, commit, redraw, realign = () => {}, onRefresh = () => {}}) {
  const panel = document.createElement('div'), select = document.createElement('select');
  const opacity = document.createElement('input'), status = document.createElement('output');
  select.setAttribute('aria-label', 'Imagery layer');
  opacity.type = 'number'; opacity.min = '0'; opacity.max = '1'; opacity.step = '.05'; opacity.value = '.7';
  opacity.setAttribute('aria-label', 'Imagery opacity');
  status.setAttribute('aria-live', 'polite');
  function layers(root) { return root?.userData.terrainRuntime.definition.worldMap?.imageryLayers || []; }
  function refresh() {
    const prior = select.value, root = terrain();
    select.replaceChildren();
    for (const layer of layers(root)) {
      const option = document.createElement('option'); option.value = layer.id;
      option.textContent = `${layer.visible ? 'Visible' : 'Hidden'} · ${layer.path.split('/').at(-1)} · ${layer.acquisitionDate || 'date unknown'}`;
      select.append(option);
    }
    if (layers(root).some(layer => layer.id === prior)) select.value = prior;
    const selected = layers(root).find(layer => layer.id === select.value);
    if (selected) opacity.value = String(selected.opacity);
  }
  function button(label, action) {
    const element = document.createElement('button'); element.textContent = label;
    element.onclick = () => { try { action(); } catch (error) { status.textContent = error.message; } };
    return element;
  }
  function edit(change) {
    const root = terrain();
    if (!root) throw Error('Select a terrain first.');
    const map = validateWorldMap(root.userData.terrainRuntime.definition.worldMap);
    const index = (map.imageryLayers || []).findIndex(layer => layer.id === select.value);
    if (index < 0) throw Error('Select an imagery layer.');
    change(map.imageryLayers, index);
    validateWorldMap(map); commit(root, map); refresh(); redraw();
    status.textContent = 'Imagery layer updated.';
  }
  select.onfocus = refresh;
  select.onchange = () => {
    const layer = layers(terrain()).find(item => item.id === select.value);
    if (layer) {
      opacity.value = String(layer.opacity);
      status.textContent = `${layer.attribution || 'Source unspecified'} · ${layer.acquisitionDate || 'date unknown'} · confidence ${layer.confidence} · RMS ${layer.registration.rms.toFixed(3)} m · ${layer.notes}`;
    }
  };
  panel.append(select, opacity, button('Refresh imagery', () => { refresh(); onRefresh(); redraw(); }),
    button('Set opacity', () => edit((items, index) => { items[index].opacity = Number(opacity.value); })),
    button('Show / hide', () => edit((items, index) => { items[index].visible = !items[index].visible; })),
    button('Move earlier', () => edit((items, index) => { if (index > 0) [items[index - 1], items[index]] = [items[index], items[index - 1]]; })),
    button('Move later', () => edit((items, index) => { if (index < items.length - 1) [items[index + 1], items[index]] = [items[index], items[index + 1]]; })),
    button('Realign selected', () => {
      const layer = layers(terrain()).find(item => item.id === select.value);
      if (!layer) throw Error('Select an imagery layer.');
      realign(structuredClone(layer));
    }),
    button('Remove layer', () => edit((items, index) => { items.splice(index, 1); })), status);
  host.append(panel);
  refresh();
  return {refresh, dispose() { panel.remove(); }};
}
