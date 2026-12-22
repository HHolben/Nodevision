// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/WavPreview.mjs
// This module fetches native WAV documents and draws a selected channel using the shared waveform reducer, independently of browser audio playback.

import { decodeWav } from "./DecodeWav.mjs";
import { createWaveformLayers } from "../Layers/WaveformLayers.mjs";
import { createWaveformViewport } from "../Viewport/Viewport.mjs";
import { createOverviewCache } from "../Viewport/RenderData.mjs";
import { rememberSourceExtrema } from "../Layers/WaveformTransform.mjs";

export function createWavPreview({ canvas, status, selector, host, viewportFactory = createWaveformViewport, onLayers = () => {} }) {
  let revision = 0, controller, doc, viewport, layers, unsubscribe, overview;

  // Keep the selector and viewport in sync with this preview's layer collection.
  function refreshLayers(fit = false) {
    const list = layers.list();
    selector.replaceChildren();
    for (const layer of list) {
      const option = document.createElement('option');
      option.value = layer.id;
      option.textContent = layer.name;
      selector.appendChild(option);
    }
    selector.hidden = list.length < 2;
    selector.value = layers.selected() || '';
    viewport.setTraces?.(list.map(layer => ({ ...layer, selected: layer.id === layers.selected(), channel: layers.resolve(layer.source) })), { fit });
  }

  function draw(options) {
    if (!doc) return;
    if (selector.value && selector.value !== layers.selected()) layers.select(selector.value);
    viewport.draw(options);
  }

  // Replace only this preview's resources and reject stale or disconnected loads.
  async function load(url, filename) {
    const current = ++revision;
    controller?.abort();
    controller = new AbortController();
    onLayers(null);
    unsubscribe?.();
    unsubscribe = null;
    layers?.dispose();
    layers = null;
    viewport?.dispose();
    viewport = null;
    overview?.clear();
    overview = null;
    doc = null;
    selector.replaceChildren();
    selector.hidden = true;
    status.textContent = "Loading waveform...";
    const localController = controller;
    const observer = typeof MutationObserver === "function" ? new MutationObserver(() => {
      if (!host.isConnected) localController.abort();
    }) : null;
    if (observer && host.isConnected) observer.observe(document, { childList: true, subtree: true });
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      const bytes = await response.arrayBuffer();
      if (current !== revision || !host.isConnected) return;
      const parsed = decodeWav(bytes, { filename });
      if (current !== revision || !host.isConnected) return;
      doc = parsed;
      overview = createOverviewCache();
      for (const channel of doc.channels) rememberSourceExtrema(channel, overview.get(channel));
      layers = createWaveformLayers(doc);
      viewport = viewportFactory({ canvas, host, channel: doc.channels[0], overviewCache: overview, enableSelection: true });
      unsubscribe = layers.subscribe(event => { if (event.kind !== 'destination') refreshLayers(); });
      refreshLayers(true);
      onLayers(layers);
      status.textContent = "Waveform ready (static preview; playback is separate; layers are temporary)";
      draw();
    } catch (error) {
      if (current !== revision || error.name === "AbortError" || !host.isConnected) return;
      status.textContent = `Waveform unavailable: ${error.message}`;
    } finally {
      observer?.disconnect();
    }
  }

  // Dispose the load, provider, viewport, and bounded caches with their owner.
  function dispose() {
    revision++;
    controller?.abort();
    onLayers(null);
    unsubscribe?.();
    layers?.dispose();
    layers = null;
    viewport?.dispose();
    viewport = null;
    overview?.clear();
    overview = null;
    doc = null;
  }

  return { load, draw, dispose, setPlaybackCursor: time => viewport?.setPlaybackCursor?.(time), selection: () => viewport?.selection?.() || null };
}
