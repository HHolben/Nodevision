// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Viewport/Coordinates.mjs
// This module converts relative waveform time and physical amplitudes to and from plot pixels and determines visible half-open sample ranges.
import { timeRange } from '../Ranges.mjs';
export function validateView(v) {
  if (![v.start, v.duration, v.min, v.max, v.width, v.height].every(Number.isFinite) || v.duration <= 0 || v.start + v.duration <= v.start || v.min >= v.max || v.width <= 0 || v.height <= 0) throw new RangeError('Invalid waveform viewport');
  return v;
}
export function timeToX(v, time) { validateView(v); return (time - v.start) / v.duration * v.width; }
export function xToTime(v, x) { validateView(v); return v.start + x / v.width * v.duration; }
export function amplitudeToY(v, value) { validateView(v); return (v.max - value) / (v.max - v.min) * v.height; }
export function yToAmplitude(v, y) { validateView(v); return v.max - y / v.height * (v.max - v.min); }
export function visibleRange(v, channel) { validateView(v); return timeRange(channel.timing, channel.count, v.start, v.start + v.duration); }
export function clip(value, low, high) { return Math.max(low, Math.min(high, value)); }
