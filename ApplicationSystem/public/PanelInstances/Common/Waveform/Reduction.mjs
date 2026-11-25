// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Reduction.mjs
// This module reduces a visible waveform sample range into complete calibrated minimum and maximum buckets for use by any graphical renderer.

import { sampleRange, timeRange } from "./Ranges.mjs";
import { sampleRangeExtrema } from "./Samples.mjs";
import { physicalRange } from "./Calibration.mjs";

const reductionSources = new WeakMap();
export function reductionBelongsTo(channel, reduction) { return reductionSources.get(reduction) === channel; }

export function reduceWaveform(channel, { range, time, buckets } = {}) {
  if (!Number.isSafeInteger(buckets) || buckets <= 0) throw new RangeError("Invalid bucket count");
  if (range && time) throw new TypeError("Specify a sample or time range, not both");
  const visible = time ? timeRange(channel.timing, channel.count, time.start, time.end)
    : sampleRange(channel.count, range?.start ?? 0, range?.end ?? channel.count);
  const length = visible.end - visible.start;
  const count = Math.min(length, buckets);
  const starts = new Float64Array(count), ends = new Float64Array(count);
  const minimum = new Float64Array(count), maximum = new Float64Array(count);
  for (let b = 0; b < count; b++) {
    const start = visible.start + Math.floor(b * length / count);
    const end = visible.start + Math.floor((b + 1) * length / count);
    const { min, max } = sampleRangeExtrema(channel.samples, start, end);
    const physical = physicalRange(channel.calibration, min, max);
    starts[b] = start; ends[b] = end; minimum[b] = physical.min; maximum[b] = physical.max;
  }
  const result = { range: visible, count, starts, ends, minimum, maximum };
  reductionSources.set(result, channel); return result;
}
