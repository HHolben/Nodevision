// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/ViewPLY.mjs
// This module previews bounded point-only PLY files in the shared point renderer and preserves the existing text viewer for polygonal PLY files.

import { renderFile as renderText } from './ViewText.mjs';
import { toNotebookAssetUrl } from '../../../utils/notebookPath.mjs';
import { parsePlyHeader, PLY_HEADER_LIMIT } from '../../../PointCloud/PlyHeader.mjs';
import { decodePlyPoints, PLY_MAX_BYTES, PLY_ASCII_MAX_BYTES } from '../../../PointCloud/PlyPoints.mjs';
import { readPlyRange } from '../../../PointCloud/PlySource.mjs';

const requests = new WeakMap();
async function loadDisplayModules() {
  return Promise.all([import('../../../PointCloud/PointCloudDisplay.mjs'), import('/lib/three/three.module.js'), import('/lib/three/OrbitControls.js')]);
}
export async function renderFile(filename, panel, iframe, serverBase, options = {}) {
  return renderPlyFile(filename, panel, iframe, serverBase, options, loadDisplayModules);
}
export async function renderPlyFile(filename, panel, iframe, serverBase, options, loadModules, delegate = renderText) {
  panel._dispose?.();
  requests.get(panel)?.abort();
  const controller = new AbortController();
  requests.set(panel, controller);
  const timer = setTimeout(() => controller.abort(), 10000);
  let disposed = false, disposeDisplay = null;
  const current = () => !disposed && requests.get(panel) === controller && (!options.isCurrent || options.isCurrent());
  panel._dispose = () => { disposed = true; controller.abort(); clearTimeout(timer); disposeDisplay?.(); disposeDisplay = null; };
  const url = toNotebookAssetUrl(filename, {base: serverBase});
  panel.replaceChildren();
  const status = document.createElement('p');
  status.textContent = 'Reading PLY header…';
  const link = document.createElement('a');
  link.href = url; link.textContent = 'Open or download file'; link.target = '_blank'; link.rel = 'noopener noreferrer';
  panel.append(status, link);
  try {
    const initial = await readPlyRange(url, PLY_HEADER_LIMIT - 1, controller.signal);
    if (!current()) return;
    let header;
    try { header = parsePlyHeader(initial.bytes); }
    catch (error) {
      // Preserve the prior text-view workflow for PLY variants this viewer cannot inspect.
      if (!current()) return;
      return await delegate(filename, panel, iframe, serverBase, options);
    }
    if (header.mesh) {
      if (!current()) return;
      return await delegate(filename, panel, iframe, serverBase, options);
    }
    const budget = header.format === 'ascii' ? PLY_ASCII_MAX_BYTES : PLY_MAX_BYTES;
    if (initial.size > budget) throw Error(`PLY point preview exceeds the ${budget / 1024 / 1024} MiB limit.`);
    const full = initial.bytes.length === initial.size ? initial : await readPlyRange(url, initial.size - 1, controller.signal, fetch, initial.size);
    if (!current()) return;
    const sample = decodePlyPoints(full.bytes);
    const [{mountPointCloud}, THREE, {OrbitControls}] = await loadModules();
    if (!current() || controller.signal.aborted) return;
    const total = sample.header.vertexCount;
    const update = (count, filter = null, region = false) => {
      const method = count < total && !region && sample.sampling === 'all source points' ? 'distributed source indices' : sample.sampling;
      status.textContent = `PLY ${sample.header.format} · ${count.toLocaleString()} of ${total.toLocaleString()} points displayed (${method}${region ? '; bounded region' : ''}${count < total ? '; partial preview' : ''}).`;
    };
    sample.sourceName = filename;
    disposeDisplay = mountPointCloud(panel, sample, THREE, OrbitControls, update);
    update(sample.points.count);
    const details = document.createElement('p');
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < sample.points.count; i++) {
      for (let axis = 0; axis < 3; axis++) {
        const value = sample.points.coordinates[i * 3 + axis];
        min[axis] = Math.min(min[axis], value); max[axis] = Math.max(max[axis], value);
      }
    }
    details.textContent = `Sample bounds: ${min.map((value, axis) => `${value} to ${max[axis]}`).join('; ')}. Available: XYZ${sample.points.rgb ? ', RGB' : ''}${sample.points.normals ? ', normals' : ''}. CRS unknown; display uses X/Y horizontal and Z vertical. Source coordinates are unchanged.`;
    panel.appendChild(details);
  } catch (error) {
    if (current()) status.textContent = controller.signal.aborted ? 'PLY preview timed out.' : `PLY preview unavailable: ${error.message}`;
  } finally { clearTimeout(timer); }
}
