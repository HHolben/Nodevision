// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Ranges.mjs
// This module validates half-open sample ranges and maps half-open relative time intervals to uniformly sampled waveform indices.

import { firstAtOrAfter } from "./Timing.mjs";

export function sampleRange(count, start = 0, end = count) {
  if (!Number.isSafeInteger(count) || count < 0 || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || end > count) throw new RangeError("Invalid sample range");
  return Object.freeze({ start, end });
}
export function timeRange(timing, count, startTime, endTime) {
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime < startTime) throw new RangeError("Invalid time range");
  const start = firstAtOrAfter(timing, count, startTime) ?? count;
  const end = firstAtOrAfter(timing, count, endTime) ?? count;
  return sampleRange(count, start, end);
}
