// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Viewport/CanvasRenderer.mjs
// This module draws calibrated waveform envelopes or original sample markers and a synchronized overview without changing the source data.
import { timeAt } from '../Timing.mjs';
import { timeToX, amplitudeToY } from './Coordinates.mjs';
import { drawAxes } from './Axes.mjs';
import { prepareTraceRange } from './RenderData.mjs';
import { createTransformedSignal, identityTransform, transformedExtrema } from '../Layers/WaveformTransform.mjs';
export function renderViewport(canvas, channel, view, overview, full, traces = null, traceCache = null) {
  const ctx = canvas.getContext('2d'); if (!ctx) return;
  const left = 64, top = 10, w = view.width, h = view.height;
  ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight); ctx.fillStyle = '#0a0a0a'; ctx.fillRect(0, 0, canvas.clientWidth, canvas.clientHeight);
  drawAxes(ctx, view, left, top, channel.calibration.unit);
  ctx.save(); ctx.beginPath(); ctx.rect(left, top, w, h); ctx.clip();
  for (const item of (traces ?? [{ channel, color: '#48d14f' }])) {
  const transform = item.transform || identityTransform, signal = createTransformedSignal(item.channel, item.source, transform);
  const range = signal.sourceRange(view.start, view.start + view.duration);
  const trace = traceCache ? traceCache.getRange(item.channel, range, view.width) : prepareTraceRange(item.channel, range, view.width); ctx.strokeStyle = item.color; ctx.fillStyle = item.color; ctx.lineWidth = item.selected ? 2 : 1; ctx.beginPath();
  if (trace.kind === 'samples') {
    for (const [time, value] of trace.points) { const x = left + timeToX(view, signal.toLayerTime(time)), y = top + amplitudeToY(view, transform.amplitudeScale * value + transform.signalOffset + transform.displayOffset); ctx.moveTo(x - 2, y); ctx.lineTo(x + 2, y); ctx.moveTo(x, y - 2); ctx.lineTo(x, y + 2); }
  } else {
    const d = trace.data; for (let i = 0; i < d.count; i++) {
      const time = timeAt(item.channel.timing, (d.starts[i] + d.ends[i] - 1) / 2), x = left + timeToX(view, signal.toLayerTime(time));
      const range = transformedExtrema(transform, d.minimum[i], d.maximum[i]);
      const y1 = top + amplitudeToY(view, range.max + transform.displayOffset), y2 = top + amplitudeToY(view, range.min + transform.displayOffset); ctx.moveTo(x, y1); ctx.lineTo(x, Math.max(y1 + 1, y2));
    }
  }
  ctx.stroke(); } ctx.restore();
  const oy = top + h + 30, oh = 38; ctx.fillStyle = '#171717'; ctx.fillRect(left, oy, w, oh);
  const overviewTransform = traces?.[0]?.transform || identityTransform, overviewSignal = createTransformedSignal(channel, traces?.[0]?.source, overviewTransform);
  let min = Infinity, max = -Infinity; for (let i = 0; i < overview.count; i++) { const r = transformedExtrema(overviewTransform, overview.minimum[i], overview.maximum[i]); min = Math.min(min, r.min); max = Math.max(max, r.max); }
  if (min === max) { min -= 0.5; max += 0.5; }
  ctx.strokeStyle = '#3a8b42'; ctx.beginPath();
  for (let i = 0; i < overview.count; i++) { const time = timeAt(channel.timing, (overview.starts[i] + overview.ends[i] - 1) / 2); const x = left + (overviewSignal.toLayerTime(time) - full.start) / full.duration * w; const r = transformedExtrema(overviewTransform, overview.minimum[i], overview.maximum[i]); ctx.moveTo(x, oy + (max - r.max) / (max - min) * oh); ctx.lineTo(x, oy + (max - r.min) / (max - min) * oh + 1); } ctx.stroke();
  ctx.fillStyle = 'rgba(130,180,255,.25)'; ctx.fillRect(left + (view.start - full.start) / full.duration * w, oy, view.duration / full.duration * w, oh);
}
