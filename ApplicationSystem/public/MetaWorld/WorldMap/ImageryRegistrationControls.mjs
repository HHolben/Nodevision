// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/ImageryRegistrationControls.mjs
// This module captures paired image and terrain-local map points for a non-destructive World Map image registration.

import { pixelToWorld } from './Coordinates.mjs';
import { createImageryLayer, validateImagePath } from './ImageryModel.mjs';
import { validateWorldMap } from './Definition.mjs';
import { createImageryPicker } from './ImageryPicker.mjs';
import { appendProjectedImageryControls } from './ImageryProjectedControls.mjs';
import { projectedImageControlPoints } from './ImageryProjectedRegistration.mjs';
import { createImageryPointPreview } from './ImageryPointPreview.mjs';
import { createImageryProvenanceControls, createImageryTextInput } from './ImageryProvenanceControls.mjs';
import { createImageryImageLoader } from './ImageryImageLoader.mjs';

export function appendImageryRegistration({host, mapCanvas, view, terrain, commit, redraw, createImage = () => new Image(), makeId = () => crypto.randomUUID(), loadGeoTiff}) {
  const panel = document.createElement('div');
  const path = createImageryTextInput('Image /Notebook/ path');
  const provenance = createImageryProvenanceControls();
  const status = document.createElement('output');
  status.setAttribute('aria-live', 'polite');
  let image = null, points = [], pending = null, imagePath = '', imageTerrain = null, layout = null;
  let editingId = null, editingBaseline = null, previewLayer = null, sourceGeoreference = null;
  const picker = createImageryPicker({host: panel, onSelect: value => { path.value = value; sourceChanged(); }, onError: message => { status.textContent = message; }});
  function button(label, action) {
    const element = document.createElement('button');
    element.textContent = label;
    element.onclick = () => { try { action(); } catch (error) { status.textContent = error.message; } };
    return element;
  }
  const display = createImageryPointPreview({onSelect: sourcePoint, onRemove(index) {
    points.splice(index, 1);
    pending = null;
    previewLayer = null;
    sourceGeoreference = null;
    updatePoints();
    redraw();
  }});
  const {preview, pairList} = display;
  function updatePoints() { display.update(image, layout, points); }
  const loader = createImageryImageLoader({
    createImage, loadGeoTiff,
    onReady(candidate, metadata) {
      image = candidate;
      const width = image.naturalWidth, height = image.naturalHeight;
      const scale = Math.min(preview.width / width, preview.height / height);
      layout = {scale, x: (preview.width - width * scale) / 2, y: (preview.height - height * scale) / 2};
      updatePoints();
      status.textContent = `${width} × ${height}. ${points.length} pairs loaded. Click image and map locations; use at least three pairs.`;
      if (metadata && !editingId) {
        try { applyProjected(metadata.projectedCrs, metadata.bounds, 'embedded'); }
        catch (error) { status.textContent = `Image CRS ${metadata.projectedCrs}: ${error.message} Manual alignment remains available.`; }
      }
    },
    onError(message) { image = null; status.textContent = message; }
  });
  function resetSource() {
    loader.cancel();
    image = null;
    points = [];
    pending = null;
    layout = null;
    imagePath = '';
    imageTerrain = null;
    editingId = null;
    editingBaseline = null;
    previewLayer = null;
    sourceGeoreference = null;
    updatePoints();
    redraw();
  }
  function sourceChanged() { resetSource(); status.textContent = 'Source changed; load the image again.'; }
  path.addEventListener('input', sourceChanged);
  function load() {
    const source = validateImagePath(path.value.trim());
    resetSource();
    imagePath = source;
    imageTerrain = terrain()?.uuid;
    status.textContent = 'Loading local image…';
    loader.load(source);
  }
  function sourcePoint(event) {
    if (!image || !layout || imageTerrain !== terrain()?.uuid) { status.textContent = 'Load the image for the current terrain first.'; return; }
    const box = preview.getBoundingClientRect();
    const x = ((event.clientX - box.left) * preview.width / box.width - layout.x) / layout.scale;
    const y = ((event.clientY - box.top) * preview.height / box.height - layout.y) / layout.scale;
    if (x < 0 || y < 0 || x > image.naturalWidth || y > image.naturalHeight) return;
    previewLayer = null;
    redraw();
    sourceGeoreference = null;
    pending = [x, y];
    status.textContent = `Image point selected. Click its matching map location (${points.length} pairs recorded).`;
  }
  function mapPoint(event) {
    if (!pending) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const root = terrain();
    if (!root || root.uuid !== imageTerrain) { pending = null; points = []; status.textContent = 'Terrain changed; reload the image.'; return; }
    if (points.length >= 64) { pending = null; status.textContent = 'A layer can contain at most 64 control pairs.'; return; }
    const box = mapCanvas.getBoundingClientRect();
    const x = (event.clientX - box.left) * view.width / box.width, y = (event.clientY - box.top) * view.height / box.height;
    const world = pixelToWorld(view, x, y);
    points.push({source: pending, target: [world[0] - root.position.x, world[1] - root.position.z]});
    pending = null;
    previewLayer = null;
    updatePoints();
    redraw();
    status.textContent = `${points.length} pairs recorded. Select another image point or add the layer.`;
  }
  function makeLayer() {
    const root = terrain();
    if (!image || !layout || !root || root.uuid !== imageTerrain) throw Error('Load the image for the current terrain first.');
    return createImageryLayer({id: editingId || makeId(), path: imagePath, width: image.naturalWidth, height: image.naturalHeight, controls: structuredClone(points), ...provenance.read(), sourceGeoreference});
  }
  function previewAlignment() {
    previewLayer = makeLayer();
    status.textContent = `Preview RMS: ${previewLayer.registration.rms.toFixed(3)} m; residuals do not establish geographic accuracy. Affine alignment is not orthorectification.`;
    redraw();
  }
  function add() {
    const root = terrain();
    const layer = makeLayer();
    const map = validateWorldMap(root.userData.terrainRuntime.definition.worldMap);
    if (editingId) {
      const index = (map.imageryLayers || []).findIndex(item => item.id === editingId);
      if (index < 0 || JSON.stringify(map.imageryLayers[index]) !== editingBaseline) throw Error('Layer changed since editing began; refresh and realign it again.');
      layer.visible = map.imageryLayers[index].visible;
      layer.opacity = map.imageryLayers[index].opacity;
      map.imageryLayers[index] = layer;
    } else map.imageryLayers = [...(map.imageryLayers || []), layer];
    validateWorldMap(map);
    commit(root, map);
    pending = null;
    points = [];
    editingId = null;
    editingBaseline = null;
    previewLayer = null;
    updatePoints();
    status.textContent = `Image layer added. Control-point RMS: ${layer.registration.rms.toFixed(3)} m. Affine alignment is not orthorectification.`;
    redraw();
  }
  const explanation = document.createElement('p');
  explanation.textContent = 'Manual affine alignment uses image pixels and terrain-local metres. Choose at least three noncollinear pairs; it does not correct perspective or terrain relief.';
  function removeLast() {
    points.pop();
    pending = null;
    previewLayer = null;
    sourceGeoreference = null;
    updatePoints();
    redraw();
    status.textContent = `${points.length} pairs remain.`;
  }
  function clearPoints() {
    points = [];
    removeLast();
  }
  panel.append(explanation, path, button('Browse Notebook', () => { void picker.open(); }),
    button('Load image', load), ...provenance.elements, preview, pairList,
    button('Preview alignment', previewAlignment), button('Add / save registered layer', add),
    button('Remove last pair', removeLast), button('Clear control points', clearPoints), status);
  function applyProjected(crs, bounds, method = 'declared') {
    const root = terrain();
    if (!image || !layout || !root || root.uuid !== imageTerrain) throw Error('Load the image for the current terrain first.');
    if (root.rotation && [root.rotation.x, root.rotation.y, root.rotation.z].some(value => Math.abs(value) > 1e-10)) throw Error('Projected image bounds require an unrotated terrain.');
    if (root.scale && [root.scale.x, root.scale.y, root.scale.z].some(value => Math.abs(value - 1) > 1e-10)) throw Error('Projected image bounds require an unscaled terrain object.');
    const frame = root.userData.terrainRuntime.generator?.terrainSampler?.coordinateFrame;
    points = projectedImageControlPoints(frame, crs, bounds, image.naturalWidth, image.naturalHeight);
    sourceGeoreference = {projectedCrs: crs, bounds: [...bounds], orientation: 'north-up', method};
    pending = null;
    previewLayer = null;
    updatePoints();
    redraw();
    status.textContent = 'Declared projected image bounds converted to terrain-local control points. Preview before saving.';
  }
  const projected = appendProjectedImageryControls(panel, applyProjected, message => { status.textContent = message; });
  host.append(panel);
  mapCanvas.addEventListener('pointerdown', mapPoint, true);
  function realign(layer) {
    path.value = layer.path;
    provenance.write(layer);
    load();
    points = structuredClone(layer.controls);
    sourceGeoreference = structuredClone(layer.sourceGeoreference || null);
    updatePoints();
    editingId = layer.id;
    editingBaseline = JSON.stringify(layer);
    status.textContent = `${points.length} existing pairs loaded; remove the last pair or clear and recapture.`;
  }
  return {
    realign,
    getPreview(root) { return root?.uuid === imageTerrain ? previewLayer : null; },
    dispose() {
      picker.dispose();
      projected.dispose();
      display.dispose();
      loader.dispose();
      path.removeEventListener('input', sourceChanged);
      mapCanvas.removeEventListener('pointerdown', mapPoint, true);
      panel.remove();
    }
  };
}
