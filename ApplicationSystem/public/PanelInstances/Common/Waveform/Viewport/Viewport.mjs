// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Viewport/Viewport.mjs
// This module assembles a reusable Canvas waveform viewport with non-destructive navigation, bounded overview caching, resize observation, and disposal.
import { createViewportState } from './ViewportState.mjs';
import { createOverviewCache, createTraceCache } from './RenderData.mjs';
import { createScheduler } from './Scheduler.mjs';
import { renderViewport } from './CanvasRenderer.mjs';
import { mountNavigation } from './Navigation.mjs';
import { createTransformedSignal, identityTransform, transformedExtrema } from '../Layers/WaveformTransform.mjs';
export function createWaveformViewport({ canvas, host, channel, overviewCache = createOverviewCache(), enableSelection = false }) {
  const state = createViewportState(channel), cache = overviewCache, traceCache = createTraceCache();
  let traces = [{ id: channel.id, channel, color: '#48d14f', visible: true }];
  const compatible = () => { const visible = traces.filter(t => t.visible); const unit = visible[0]?.channel.calibration.unit; return visible.filter(t => t.channel.calibration.unit === unit); };
  const message = document.createElement('div'); message.style.cssText = 'font:12px sans-serif;color:#a06000'; host.insertBefore(message, canvas.nextSibling);
  function fitSource() { const data = cache.get(state.source()); if (!data.count) return; let min = Infinity, max = -Infinity; for (let i = 0; i < data.count; i++) { min = Math.min(min, data.minimum[i]); max = Math.max(max, data.maximum[i]); } state.fitAmplitude(min, max); }
  function fitVisible() { let min = Infinity, max = -Infinity; for (const trace of compatible()) { const d = cache.get(trace.channel); for (let i = 0; i < d.count; i++) { const transform = trace.transform || identityTransform, range = transformedExtrema(transform, d.minimum[i], d.maximum[i]); min = Math.min(min, range.min + transform.displayOffset); max = Math.max(max, range.max + transform.displayOffset); } } if (Number.isFinite(min)) state.fitAmplitude(min, max); }
  fitSource();
  canvas.style.height = '300px'; canvas.style.width = '100%';
  let size = '', disposed = false, cursor = null, selection = null, selecting = null;
  const scheduler = createScheduler(() => { if (disposed || !size) return; const v = state.get(), visible = compatible(); if (!visible.length) { const ctx = canvas.getContext('2d'); ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.fillStyle = '#777'; ctx.fillText('No visible waveform layers', 12, 24); return; } renderViewport(canvas, visible[0].channel, v, cache.get(visible[0].channel), state.full(), visible, traceCache);
    const ctx = canvas.getContext('2d'), x = time => 64 + (time - v.start) / v.duration * v.width;
    ctx.save(); ctx.beginPath(); ctx.rect(64, 10, v.width, v.height); ctx.clip();
    if (selection) { ctx.fillStyle = 'rgba(100,150,255,.22)'; ctx.fillRect(x(selection.start), 10, x(selection.end) - x(selection.start), v.height); }
    if (Number.isFinite(cursor)) { ctx.strokeStyle = '#ffcd43'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x(cursor), 10); ctx.lineTo(x(cursor), 10 + v.height); ctx.stroke(); }
    ctx.restore();
  });
  const update = () => scheduler.schedule();
  const cleanupNavigation = mountNavigation(host, canvas, state, cache, update, fitVisible);
  const timeAtPointer = e => { const r = canvas.getBoundingClientRect(), v = state.get(); return v.start + Math.max(0, Math.min(1, (e.clientX - r.left - 64) / v.width)) * v.duration; };
  const selectDown = e => { if (!enableSelection || !e.shiftKey || e.button !== 0) return; e.stopImmediatePropagation(); selecting = timeAtPointer(e); selection = { start: selecting, end: selecting }; canvas.dispatchEvent(new CustomEvent('nv-waveform-selection-changed')); canvas.setPointerCapture?.(e.pointerId); update(); };
  const selectMove = e => { if (selecting === null) return; e.stopImmediatePropagation(); const time = timeAtPointer(e); selection = { start: Math.min(selecting, time), end: Math.max(selecting, time) }; update(); };
  const selectUp = e => { if (selecting === null) return; e.stopImmediatePropagation(); selecting = null; if (selection.end <= selection.start) selection = null; update(); };
  canvas.addEventListener('pointerdown', selectDown, true); canvas.addEventListener('pointermove', selectMove, true); canvas.addEventListener('pointerup', selectUp, true); canvas.addEventListener('pointercancel', selectUp, true);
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
    setPlaybackCursor(time) { cursor = Number.isFinite(time) ? time : null; if (cursor === null) delete canvas.dataset.playbackTime; else canvas.dataset.playbackTime = String(cursor); update(); },
    selection() { return selection ? { ...selection } : null; },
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
    dispose() { disposed = true; observer?.disconnect(); window.removeEventListener('resize', resize); canvas.removeEventListener('pointerdown', selectDown, true); canvas.removeEventListener('pointermove', selectMove, true); canvas.removeEventListener('pointerup', selectUp, true); canvas.removeEventListener('pointercancel', selectUp, true); cleanupNavigation(); message.remove(); scheduler.dispose(); cache.clear(); traceCache.clear(); },
  };
}
