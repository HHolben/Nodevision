// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Viewport/Viewport.mjs
// This module assembles a reusable Canvas waveform viewport with non-destructive navigation, bounded overview caching, resize observation, and disposal.
import { createViewportState } from './ViewportState.mjs';
import { createOverviewCache, createTraceCache } from './RenderData.mjs';
import { createScheduler } from './Scheduler.mjs';
import { renderViewport } from './CanvasRenderer.mjs';
import { mountNavigation } from './Navigation.mjs';
import { createTransformedSignal, identityTransform, transformedExtrema } from '../Layers/WaveformTransform.mjs';
export function createWaveformViewport({ canvas, host, channel, overviewCache = createOverviewCache() }) {
  const state = createViewportState(channel), cache = overviewCache, traceCache = createTraceCache();
  let traces = [{ id: channel.id, channel, color: '#48d14f', visible: true }];
  const compatible = () => { const visible = traces.filter(t => t.visible); const unit = visible[0]?.channel.calibration.unit; return visible.filter(t => t.channel.calibration.unit === unit); };
  const message = document.createElement('div'); message.style.cssText = 'font:12px sans-serif;color:#a06000'; host.insertBefore(message, canvas.nextSibling);
  function fitSource() { const data = cache.get(state.source()); if (!data.count) return; let min = Infinity, max = -Infinity; for (let i = 0; i < data.count; i++) { min = Math.min(min, data.minimum[i]); max = Math.max(max, data.maximum[i]); } state.fitAmplitude(min, max); }
  function fitVisible() { let min = Infinity, max = -Infinity; for (const trace of compatible()) { const d = cache.get(trace.channel); for (let i = 0; i < d.count; i++) { const transform = trace.transform || identityTransform, range = transformedExtrema(transform, d.minimum[i], d.maximum[i]); min = Math.min(min, range.min + transform.displayOffset); max = Math.max(max, range.max + transform.displayOffset); } } if (Number.isFinite(min)) state.fitAmplitude(min, max); }
  fitSource();
  canvas.style.height = '300px'; canvas.style.width = '100%';
  let size = '', disposed = false;
  const scheduler = createScheduler(() => { if (disposed || !size) return; const v = state.get(), visible = compatible(); if (!visible.length) { const ctx = canvas.getContext('2d'); ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.fillStyle = '#777'; ctx.fillText('No visible waveform layers', 12, 24); return; } renderViewport(canvas, visible[0].channel, v, cache.get(visible[0].channel), state.full(), visible, traceCache); });
  const update = () => scheduler.schedule();
  const cleanupNavigation = mountNavigation(host, canvas, state, cache, update, fitVisible);
  function resize() {
    const width = Math.floor(canvas.getBoundingClientRect().width), height = 300;
    if (disposed) return; if (width < 100) { size = ''; return; }
    const dpr = window.devicePixelRatio || 1, key = `${width}:${height}:${dpr}`; if (key === size) return; size = key;
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
    canvas.getContext('2d')?.setTransform(dpr, 0, 0, dpr, 0, 0); state.resize(Math.max(1, width - 74), height - 100); update();
  }
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null; observer?.observe(canvas);
  window.addEventListener('resize', resize); resize(); update();
  return {
    setTraces(next, { fit = false } = {}) { traces = next; const visible = compatible(); message.textContent = visible.length < next.filter(t => t.visible).length ? 'Layers with incompatible units are not plotted together.' : ''; if (visible.length) { state.setSources(visible.map(t => { const signal = createTransformedSignal(t.channel, t.source, t.transform || identityTransform); return { count: signal.count, timing: { origin: signal.origin, interval: signal.interval } }; })); if (fit) { state.fitTime(); fitVisible(); } } update(); },
    setChannel(next) { cache.clear(); state.setSource(next); fitSource(); update(); },
    draw(options) {
      if (options) {
        const time = Math.max(0.01, Math.min(1, options.timeScale ?? 1)); state.fitTime(); state.zoomTime(time, 0);
        state.centerTime(state.full().start + (state.full().duration - state.get().duration) * ((options.horizontalOffset ?? -1) + 1) / 2 + state.get().duration / 2);
        const scale = options.amplitudeScale ?? 1, offset = options.verticalOffset ?? 0; state.setAmplitude((-1 - offset) / scale, (1 - offset) / scale);
      }
      update();
    },
    dispose() { disposed = true; observer?.disconnect(); window.removeEventListener('resize', resize); cleanupNavigation(); message.remove(); scheduler.dispose(); cache.clear(); traceCache.clear(); },
  };
}
