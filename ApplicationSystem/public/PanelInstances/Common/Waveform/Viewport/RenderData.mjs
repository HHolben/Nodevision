// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Viewport/RenderData.mjs
// This module prepares calibrated extrema and individual waveform samples for a visible time interval without mutating or copying source buffers.
import { reduceWaveform } from '../Reduction.mjs';
import { channelPhysical } from '../Channel.mjs';
import { timeAt } from '../Timing.mjs';
import { visibleRange } from './Coordinates.mjs';

// Preserve individual points at high zoom and exact min/max buckets at lower zoom.
export function prepareTrace(channel, view) {
  const range = visibleRange(view, channel);
  return prepareTraceRange(channel, range, view.width);
}

export function prepareTraceRange(channel, range, width) {
  const count = range.end - range.start;
  if (count <= width / 4) {
    const points = [];
    for (let i = range.start; i < range.end; i++) {
      points.push([timeAt(channel.timing, i), channelPhysical(channel, i)]);
    }
    return { kind: 'samples', points, range };
  }
  return { kind: 'envelope', data: reduceWaveform(channel, { range, buckets: Math.max(1, Math.floor(width)) }), range };
}

// Overview entries are owned by a preview and bounded independently of trace entries.
export function createOverviewCache() {
  const cache = new Map();
  return {
    get(channel) {
      if (!cache.has(channel)) {
        if (cache.size >= 8) cache.delete(cache.keys().next().value);
        cache.set(channel, reduceWaveform(channel, { buckets: 512 }));
      }
      return cache.get(channel);
    },
    clear() { cache.clear(); },
  };
}

// Cache visible reductions by source identity, half-open range, and pixel width.
export function createTraceCache(limit = 12) {
  const entries = new Map();
  function getRange(channel, range, width) {
    const key = `${range.start}:${range.end}:${Math.floor(width)}`;
    let byRange = entries.get(channel);
    if (!byRange) {
      byRange = new Map();
      entries.set(channel, byRange);
    }
    if (byRange.has(key)) return byRange.get(key);
    const data = prepareTraceRange(channel, range, width);
    byRange.set(key, data);
    while ([...entries.values()].reduce((sum, m) => sum + m.size, 0) > limit) {
      const first = entries.keys().next().value, m = entries.get(first);
      m.delete(m.keys().next().value);
      if (!m.size) entries.delete(first);
    }
    return data;
  }
  return {
    get(channel, view) { return getRange(channel, visibleRange(view, channel), view.width); },
    getRange,
    clear() { entries.clear(); },
  };
}
