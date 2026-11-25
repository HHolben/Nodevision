// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Layers/WaveformTransform.mjs
// This module validates non-destructive layer transformations and exposes calibrated signal coordinates independently of display and output devices.
import { channelPhysical } from '../Channel.mjs';
import { timeRange } from '../Ranges.mjs';
import { reduceWaveform, reductionBelongsTo } from '../Reduction.mjs';

export const identityTransform = Object.freeze({ amplitudeScale: 1, signalOffset: 0, timeScale: 1, timeShift: 0, displayOffset: 0 });
const extremaCache = new WeakMap();
export function mapTime(channel, transform, time) { const origin = channel.timing.origin; return (origin + transform.timeShift) + transform.timeScale * (time - origin); }
export function inverseTime(channel, transform, time) { const origin = channel.timing.origin; return origin + (time - (origin + transform.timeShift)) / transform.timeScale; }
export function signalAmplitude(transform, value) { return transform.amplitudeScale * value + transform.signalOffset; }
export function transformedExtrema(transform, min, max) { const a = signalAmplitude(transform, min), b = signalAmplitude(transform, max); return { min: Math.min(a, b), max: Math.max(a, b) }; }
// Accept only a complete, contiguous summary; partial ranges cannot validate a whole source.
export function rememberSourceExtrema(channel, summary) {
  if (!summary || !reductionBelongsTo(channel, summary) || summary.range?.start !== 0 || summary.range?.end !== channel.count || summary.count !== summary.minimum?.length || summary.count !== summary.maximum?.length || summary.count !== summary.starts?.length || summary.count !== summary.ends?.length) throw new RangeError('Complete source summary required');
  let end = 0, min = Infinity, max = -Infinity;
  for (let i = 0; i < summary.count; i++) {
    if (summary.starts[i] !== end || summary.ends[i] <= end || summary.ends[i] > channel.count || !Number.isFinite(summary.minimum[i]) || !Number.isFinite(summary.maximum[i]) || summary.minimum[i] > summary.maximum[i]) throw new RangeError('Invalid source summary');
    end = summary.ends[i]; min = Math.min(min, summary.minimum[i]); max = Math.max(max, summary.maximum[i]);
  }
  if (end !== channel.count) throw new RangeError('Complete source summary required');
  const extrema = summary.count ? { min, max } : { min: 0, max: 0 };
  extremaCache.set(channel, extrema); return { ...extrema };
}
function sourceExtrema(channel) {
  if (!extremaCache.has(channel)) { const r = reduceWaveform(channel, { buckets: 1 }); extremaCache.set(channel, r.count ? { min: r.minimum[0], max: r.maximum[0] } : { min: 0, max: 0 }); }
  return extremaCache.get(channel);
}
export function validateTransform(channel, input) {
  const keys = Object.keys(identityTransform);
  if (!input || Object.keys(input).some(k => !keys.includes(k))) throw new TypeError('Unknown transformation property');
  const transform = { ...identityTransform, ...input };
  if (!keys.every(k => typeof transform[k] === 'number' && Number.isFinite(transform[k])) || transform.timeScale <= 0) throw new RangeError('Transformation values must be finite and time scale must be positive');
  const interval = channel.timing.interval * transform.timeScale, start = channel.timing.origin + transform.timeShift;
  const last = start + Math.max(0, channel.count - 1) * interval, end = start + channel.count * interval;
  if (![interval, 1 / interval, start, last, end].every(Number.isFinite) || interval <= 0 || (channel.count && (start + interval <= start || end <= start || end <= last)) || (channel.count > 1 && start + (channel.count - 2) * interval >= last)) throw new RangeError('Transformed sample timing is not representable');
  const { min, max } = sourceExtrema(channel), range = transformedExtrema(transform, min, max);
  if (![range.min, range.max, range.min + transform.displayOffset, range.max + transform.displayOffset].every(Number.isFinite)) throw new RangeError('Transformed amplitude is not finite');
  return Object.freeze(transform);
}
export function createTransformedSignal(channel, source, transform = identityTransform) {
  const t = validateTransform(channel, transform), origin = channel.timing.origin + t.timeShift, interval = channel.timing.interval * t.timeScale;
  const bounds = sourceExtrema(channel), extrema = transformedExtrema(t, bounds.min, bounds.max);
  return Object.freeze({ source, channelId: channel.id, count: channel.count, origin, interval, rate: 1 / interval,
    first: channel.count ? origin : null, last: channel.count ? origin + (channel.count - 1) * interval : null, end: origin + channel.count * interval,
    duration: channel.count * interval, unit: channel.calibration.unit,
    toLayerTime(time) { if (!Number.isFinite(time)) throw new RangeError('Invalid time'); return mapTime(channel, t, time); },
    toSourceTime(time) { if (!Number.isFinite(time)) throw new RangeError('Invalid time'); return inverseTime(channel, t, time); },
    sample(index) { return signalAmplitude(t, channelPhysical(channel, index)); },
    sampleTime(index) { if (!Number.isSafeInteger(index) || index < 0 || index >= channel.count) throw new RangeError('Sample index out of range'); return origin + index * interval; },
    extrema() { return { ...extrema }; },
    sourceRange(start, end) { if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) throw new RangeError('Invalid range'); return timeRange({ ...channel.timing, origin, interval }, channel.count, start, end); },
  });
}
