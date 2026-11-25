// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Viewport/ViewportState.mjs
// This module manages independent, non-destructive waveform navigation state and implements bounded time and amplitude viewport operations.
import { validateView } from './Coordinates.mjs';
export function createViewportState(channel, width = 600, height = 220) {
  let source = channel, sources = [channel], fullStart, fullDuration, fullMin = -1, fullMax = 1, view;
  function fitTime() { fullStart = Math.min(...sources.map(c => c.timing.origin)); const end = Math.max(...sources.map(c => c.timing.origin + Math.max(c.count, 1) * c.timing.interval)); fullDuration = end - fullStart; }
  function reset() { view = { start: fullStart, duration: fullDuration, min: fullMin, max: fullMax, width, height }; validateView(view); }
  fitTime(); reset();
  function constrain(start, duration) {
    const minDuration = Math.max(Math.min(...sources.map(c => c.timing.interval)), Math.abs(fullStart) * Number.EPSILON * 4, Number.MIN_VALUE);
    duration = Math.max(Math.min(fullDuration, duration), Math.min(fullDuration, minDuration));
    const latest = fullStart + fullDuration - duration;
    const next = { ...view, start: Math.max(fullStart, Math.min(latest, start)), duration };
    validateView(next); view = next;
  }
  return {
    get: () => ({ ...view }), source: () => source,
    setSource(next) { source = next; sources = [next]; fitTime(); reset(); },
    setSources(next) { if (!next.length) return; source = next[0]; sources = next; fitTime(); },
    resize(w, h) { width = w; height = h; validateView({ ...view, width, height }); view = { ...view, width, height }; },
    fitTime() { constrain(fullStart, fullDuration); }, reset,
    zoomTime(factor, anchor = 0.5) { if (!Number.isFinite(factor) || factor <= 0 || !Number.isFinite(anchor)) throw new RangeError('Invalid zoom'); anchor = Math.max(0, Math.min(1, anchor)); const t = view.start + view.duration * anchor; constrain(t - view.duration * factor * anchor, view.duration * factor); },
    panTime(delta) { if (!Number.isFinite(delta)) throw new RangeError('Invalid pan'); constrain(view.start + delta, view.duration); },
    centerTime(time) { if (!Number.isFinite(time)) throw new RangeError('Invalid center'); constrain(time - view.duration / 2, view.duration); },
    setAmplitude(min, max) { const next = { ...view, min, max }; validateView(next); view = next; },
    fitAmplitude(min, max) { if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) throw new RangeError('Invalid amplitude'); const pad = max === min ? Math.max(Math.abs(min) * 0.1, 0.1) : (max - min) * 0.1; fullMin = min - pad; fullMax = max + pad; this.setAmplitude(fullMin, fullMax); },
    zoomAmplitude(factor) { if (!Number.isFinite(factor) || factor <= 0) throw new RangeError('Invalid zoom'); const center = (view.max + view.min) / 2, half = (view.max - view.min) * factor / 2; this.setAmplitude(center - half, center + half); },
    panAmplitude(delta) { if (!Number.isFinite(delta)) throw new RangeError('Invalid pan'); this.setAmplitude(view.min + delta, view.max + delta); },
    resetAmplitude() { this.setAmplitude(fullMin, fullMax); },
    full: () => ({ start: fullStart, duration: fullDuration }),
  };
}
