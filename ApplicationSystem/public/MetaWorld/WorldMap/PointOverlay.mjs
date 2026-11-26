// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/PointOverlay.mjs
// This module owns a temporary bounded LAS sample over one World Map terrain and cancels stale loads without modifying the source.

import { loadLasSample } from '../../PointCloud/LasSample.mjs';
import { validateNotebookAssetPath } from './NotebookAssetPath.mjs';
import { createImageryPicker } from './ImageryPicker.mjs';
import { mapPointSample } from './PointOverlayData.mjs';
import { worldToPixel } from './Coordinates.mjs';

function terrainFrame(root) {
  if (!root) throw Error('Select a geographic terrain first.');
  if (root.rotation && [root.rotation.x, root.rotation.y, root.rotation.z].some(value => Math.abs(value) > 1e-10)) throw Error('LAS comparison requires an unrotated terrain.');
  if (root.scale && [root.scale.x, root.scale.y, root.scale.z].some(value => Math.abs(value - 1) > 1e-10)) throw Error('LAS comparison requires an unscaled terrain object.');
  const frame = root.userData.terrainRuntime.generator?.terrainSampler?.coordinateFrame;
  if (!frame) throw Error('The selected terrain has no geographic coordinate frame.');
  return frame;
}
function frameKey(frame) {
  return JSON.stringify([frame.projectedCrs, frame.projectedToWorld([0,0,0]), frame.projectedToWorld([1,1,0])]);
}

export function mountPointOverlay({host, terrain, redraw, fetchSample = loadLasSample}) {
  const panel = document.createElement('details'), title = document.createElement('summary');
  title.textContent = 'Temporary LAS map comparison';
  const description = document.createElement('p');
  description.textContent = 'Declare the source projected CRS yourself; LAS X/Y must be easting/northing in metres. CRS and vertical datum are not verified. Large sources initially use a source-order prefix.';
  const path = document.createElement('input');
  path.setAttribute('aria-label', 'LAS Notebook path');
  path.placeholder = '/Notebook/sample.las';
  const crs = document.createElement('select');
  crs.setAttribute('aria-label', 'Declared LAS projected CRS');
  for (const value of ['', 'EPSG:26917', 'EPSG:32634']) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = value || 'Select independently verified source CRS';
    crs.append(option);
  }
  const color = document.createElement('input');
  color.type = 'color';
  color.value = '#00eaff';
  color.setAttribute('aria-label', 'LAS map point color');
  const status = document.createElement('output');
  status.setAttribute('aria-live', 'polite');
  let controller = null, generation = 0, state = null, disposed = false, pendingRoot = null, pendingFrame = null;
  const picker = createImageryPicker({host:panel,onSelect:value => {path.value = value; invalidate();},onError:message => {status.textContent = message;}});
  function clear(message = 'LAS comparison cleared.') {
    generation++;
    controller?.abort();
    controller = null;
    pendingRoot = null;
    pendingFrame = null;
    state = null;
    status.textContent = message;
    redraw();
  }
  function invalidate() { clear('Source or declared CRS changed; load the comparison again.'); }
  path.addEventListener('input', invalidate);
  crs.addEventListener('change', invalidate);
  color.addEventListener('input', redraw);
  async function load() {
    clear('Loading bounded LAS preview…');
    const root = terrain(), frame = terrainFrame(root), declared = crs.value;
    if (!declared || declared !== frame.projectedCrs) throw Error('Declare the LAS projected CRS exactly matching the selected terrain.');
    let source;
    try { source = validateNotebookAssetPath(path.value.trim()); } catch { throw Error('Select a local /Notebook/ LAS file.'); }
    if (!/\.las$/i.test(decodeURIComponent(source))) throw Error('Select an uncompressed .las file.');
    const current = generation, origin = frameKey(frame);
    controller = new AbortController();
    pendingRoot = root.uuid;
    pendingFrame = origin;
    try {
      const sample = await fetchSample(source, controller.signal);
      if (disposed || current !== generation || controller.signal.aborted) return;
      if (terrain()?.uuid !== root.uuid) { clear('Terrain changed; reload the LAS comparison.'); return; }
      if (frameKey(terrainFrame(terrain())) !== origin) throw Error('Terrain frame changed while loading; retry.');
      const mapped = mapPointSample(sample.points, frame, declared);
      controller = null;
      pendingRoot = null;
      pendingFrame = null;
      const summary = `${sample.header.pointCount.toLocaleString()} source points; ${sample.points.count.toLocaleString()} loaded (${sample.sampling}); ${mapped.count.toLocaleString()} mapped. Source CRS is user-declared and unverified; elevation is not aligned.`;
      state = {uuid:root.uuid, origin, mapped, summary};
      status.textContent = summary;
      redraw();
    } catch (error) {
      if (!disposed && current === generation) {
        controller = null;
        pendingRoot = null;
        pendingFrame = null;
        if (error.name !== 'AbortError') status.textContent = error.message;
      }
    }
  }
  function button(label, action) {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = label;
    element.onclick = () => { Promise.resolve().then(action).catch(error => { if (!disposed) status.textContent = error.message; }); };
    return element;
  }
  panel.append(title, description, path, button('Browse LAS', () => picker.open()), crs, button('Compare LAS sample', load), color, button('Clear LAS comparison', () => clear()), status);
  host.append(panel);
  function draw(context, view, root) {
    if (controller) {
      let current = false;
      try { current = root?.uuid === pendingRoot && frameKey(terrainFrame(root)) === pendingFrame; } catch {}
      if (!current) { clear('Terrain changed; reload the LAS comparison.'); return; }
    }
    if (!state) return;
    let valid = false;
    try { valid = root?.uuid === state.uuid && frameKey(terrainFrame(root)) === state.origin; } catch {}
    if (!valid) { clear('Terrain changed; reload the LAS comparison.'); return; }
    context.save();
    context.fillStyle = color.value;
    context.globalAlpha = .8;
    let visible = 0;
    for (let i = 0; i < state.mapped.count; i++) {
      const [x,y] = worldToPixel(view, state.mapped.positions[i * 2] + root.position.x, state.mapped.positions[i * 2 + 1] + root.position.z);
      if (x >= 0 && y >= 0 && x < view.width && y < view.height) {
        context.fillRect(x - 1, y - 1, 2, 2);
        visible++;
      }
    }
    context.restore();
    const nextStatus = `${state.summary} ${visible.toLocaleString()} within the current viewport.`;
    if (status.textContent !== nextStatus) status.textContent = nextStatus;
  }
  return {draw, dispose() {
    disposed = true;
    generation++;
    controller?.abort();
    path.removeEventListener('input', invalidate);
    crs.removeEventListener('change', invalidate);
    color.removeEventListener('input', redraw);
    picker.dispose();
    state = null;
    panel.remove();
  }};
}
