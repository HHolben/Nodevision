// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/ViewPointCloud.mjs
// This module loads and displays a bounded LAS point preview and prevents stale responses from replacing a newer File View selection.

import { parseLasHeader } from '../../../PointCloud/LasHeader.mjs';
import { loadLasSample, LAS_DISTRIBUTED_MAX_BYTES } from '../../../PointCloud/LasSample.mjs';
import { streamLasSample } from '../../../PointCloud/LasStreamSample.mjs';
import { toNotebookAssetUrl } from '../../../utils/notebookPath.mjs';

const requests = new WeakMap();

async function loadDisplayModules() {
  return Promise.all([
    import('../../../PointCloud/PointCloudDisplay.mjs'),
    import('/lib/three/three.module.js'),
    import('/lib/three/OrbitControls.js')
  ]);
}

export async function renderFile(filename, viewPanel, iframe, serverBase, options = {}) {
  return renderPointCloudFile(filename, viewPanel, serverBase, options, loadDisplayModules);
}

export async function renderPointCloudFile(filename, viewPanel, serverBase, options, loadModules) {
  // A panel owns at most one pending point-cloud request.
  viewPanel._dispose?.();
  requests.get(viewPanel)?.abort();
  const controller = new AbortController();
  requests.set(viewPanel, controller);
  const timer = setTimeout(() => controller.abort(), 10000);
  let disposed = false;
  let disposeDisplay = null;
  let scanController = null;
  let displayContainer = null;
  const current = () => !disposed && requests.get(viewPanel) === controller && (!options.isCurrent || options.isCurrent());
  viewPanel._dispose = () => {
    disposed = true;
    controller.abort();
    scanController?.abort();
    clearTimeout(timer);
    disposeDisplay?.();
    disposeDisplay = null;
    displayContainer?.remove();
    displayContainer = null;
  };
  const url = toNotebookAssetUrl(filename, {base: serverBase});
  viewPanel.replaceChildren();
  const title = document.createElement('h3');
  title.textContent = 'Point cloud preview';
  const status = document.createElement('p');
  status.textContent = 'Reading LAS header…';
  const link = document.createElement('a');
  link.href = url;
  link.textContent = 'Open or download file';
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  viewPanel.append(title, status, link);
  try {
    const response = await fetch(url, {headers: {Range: 'bytes=0-374'}, cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal: controller.signal});
    if (!current()) {
      await response.body?.cancel();
      return;
    }
    if (response.status !== 206) {
      await response.body?.cancel();
      throw Error(response.ok ? 'The server did not honor bounded byte ranges.' : `File unavailable (HTTP ${response.status}).`);
    }
    const range = /^bytes 0-(\d+)\/(\d+)$/.exec(response.headers.get('content-range') ?? '');
    if (!range || Number(range[1]) > 374 || Number(range[1]) >= Number(range[2])) {
      await response.body?.cancel();
      throw Error('Invalid byte range response.');
    }
    // Enforce the declared size while streaming, including on malformed responses.
    const reader = response.body.getReader();
    const bytes = new Uint8Array(Number(range[1]) + 1);
    let offset = 0;
    while (true) {
      const {value, done} = await reader.read();
      if (done) break;
      if (offset + value.length > bytes.length) {
        await reader.cancel();
        throw Error('Byte range exceeded its declared length.');
      }
      bytes.set(value, offset);
      offset += value.length;
    }
    if (offset !== bytes.length) throw Error('Incomplete byte range response.');
    const header = parseLasHeader(bytes, Number(range[2]));
    if (!current() || !viewPanel.contains(status)) return;
    status.textContent = `LAS ${header.version} · ${header.pointCount.toLocaleString()} points · format ${header.format}`;
    const details = document.createElement('p');
    details.textContent = `Source bounds: ${header.bounds.map(([min, max]) => `${min} to ${max}`).join('; ')}. Coordinate reference system not yet identified; no geographic placement has been applied.`;
    const attributes = document.createElement('p');
    const color = [2, 3, 5, 7, 8, 10].includes(header.format) ? ', RGB' : '';
    attributes.textContent = `Standard point attributes: coordinates, intensity, classification, return information${color}. Values are not yet displayed.`;
    details.textContent += ` Scale: ${header.scale.join(", ")}; offset: ${header.origin.join(", ")}.`;
    viewPanel.append(details, attributes);
    if (header.pointCount === 0) return;
    status.textContent += ' · Loading bounded point sample…';
    let sample = await loadLasSample(url, controller.signal, fetch, Number(range[2]));
    if (!current()) return;
    const [{mountPointCloud}, THREE, {OrbitControls}] = await loadModules();
    if (!current()) return;
    if (controller.signal.aborted) throw Error('Point cloud preview timed out.');
    const updateCount = (count, filter = null, region = false) => {
      const total = sample.header.pointCount.toLocaleString();
      const method = count < sample.header.pointCount && !filter && !region && sample.sampling === "all source points" ? "distributed source indices" : sample.sampling;
      status.textContent = `LAS ${sample.header.version} · ${count.toLocaleString()} of ${total} points displayed (${method}${filter !== null ? `; classification ${filter}` : ""}${region ? "; bounded region" : ""}${count < sample.header.pointCount ? "; partial preview" : ""})`;
    };
    sample.sourceName = filename;
    disposeDisplay = mountPointCloud(viewPanel, sample, THREE, OrbitControls, updateCount);
    updateCount(sample.points.count);
    if (sample.sourceBytes > LAS_DISTRIBUTED_MAX_BYTES && sample.sampling === 'source-order prefix') {
      const scan = document.createElement('button');
      scan.type = 'button';
      scan.textContent = 'Scan entire file for distributed preview';
      const scanStatus = document.createElement('p');
      scanStatus.textContent = 'Reads the entire file sequentially; the existing preview stays available.';
      viewPanel.append(scan, scanStatus);
      scan.addEventListener('click', async () => {
        if (!current()) return;
        if (scanController) { scanController.abort(); return; }
        const own = new AbortController();
        scanController = own;
        scan.textContent = 'Cancel full-file scan';
        let lastPercent = -1;
        try {
          const next = await streamLasSample(url, sample.sourceBytes, own.signal, fetch, (read, total) => {
            const percent = Math.floor(read * 100 / total);
            if (current() && scanController === own && percent !== lastPercent) {
              lastPercent = percent;
              scanStatus.textContent = `Scanning source: ${percent}% (reads the entire file).`;
            }
          });
          if (!current() || scanController !== own || own.signal.aborted) return;
          if (JSON.stringify(next.header) !== JSON.stringify(sample.header) || JSON.stringify(next.metadata) !== JSON.stringify(sample.metadata)) {
            throw Error('The source metadata changed during preview; reopen the file.');
          }
          next.sourceName = filename;
          const nextHost = document.createElement('div');
          viewPanel.appendChild(nextHost);
          let nextDispose;
          try { nextDispose = mountPointCloud(nextHost, next, THREE, OrbitControls, updateCount); }
          catch (error) { nextHost.remove(); throw error; }
          disposeDisplay?.();
          displayContainer?.remove();
          displayContainer = nextHost;
          disposeDisplay = nextDispose;
          sample = next;
          updateCount(next.points.count);
          scanStatus.textContent = `Scanned ${next.sampledBytes.toLocaleString()} bytes; decoded and retained ${next.points.count.toLocaleString()} points. Index sampling is not spatially uniform.`;
        } catch (error) {
          if (current() && scanController === own) scanStatus.textContent = own.signal.aborted ? 'Scan cancelled; previous preview retained.' : `Scan failed; previous preview retained: ${error.message}`;
        } finally {
          if (scanController === own) {
            scanController = null;
            if (current()) scan.textContent = 'Scan entire file for distributed preview';
          }
        }
      });
    }
    const projectionRecords = sample.metadata.projectionRecords.join(' and ');
    const metadataNote = projectionRecords ? ` Source contains ${projectionRecords} projection metadata; it has not been interpreted.` : '';
    details.textContent = `Source bounds: ${sample.header.bounds.map(([min, max]) => `${min} to ${max}`).join('; ')}. Coordinate reference system not yet identified; no geographic placement has been applied. Scale: ${sample.header.scale.join(", ")}; offset: ${sample.header.origin.join(", ")}.${metadataNote}`;
    attributes.textContent = 'Color by height, intensity, classification or source RGB when available. Sampling does not alter the source file.';
    if (sample.metadata.wkt !== null) {
      const disclosure = document.createElement('details');
      const summary = document.createElement('summary');
      const text = document.createElement('pre');
      summary.textContent = `Source WKT${sample.metadata.wktTruncated ? ' (truncated)' : ''}${sample.metadata.wktRecords > 1 ? ' (first record)' : ''}`;
      text.textContent = sample.metadata.wkt;
      disclosure.append(summary, text);
      viewPanel.appendChild(disclosure);
    }
  } catch (error) {
    if (!current() || !viewPanel.contains(status)) return;
    status.textContent = controller.signal.aborted ? 'Point cloud preview timed out.' : `Point cloud preview unavailable: ${error.message}`;
  } finally {
    clearTimeout(timer);
  }
}
