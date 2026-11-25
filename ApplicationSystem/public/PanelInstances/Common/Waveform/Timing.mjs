// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Timing.mjs
// This module defines uniform relative sample timing and converts between sample indices and time coordinates without using audio or platform APIs.

export function createTiming({ interval, rate, origin = 0, trigger } = {}) {
  if (rate !== undefined && (!Number.isFinite(rate) || rate <= 0)) throw new RangeError("Invalid sample rate");
  if (interval !== undefined && rate !== undefined) throw new TypeError("Specify interval or rate, not both");
  const dt = interval === undefined ? 1 / rate : interval;
  if (!Number.isFinite(dt) || dt <= 0 || !Number.isFinite(1 / dt) || !Number.isFinite(origin)) throw new RangeError("Invalid timing");
  if (trigger !== undefined && !Number.isFinite(trigger)) throw new RangeError("Invalid trigger reference");
  return Object.freeze({ kind: "uniform", interval: dt, rate: 1 / dt, origin, ...(trigger === undefined ? {} : { trigger }) });
}

function countCheck(count) {
  if (!Number.isSafeInteger(count) || count < 0) throw new RangeError("Invalid sample count");
}
function finite(value) {
  if (!Number.isFinite(value)) throw new RangeError("Coordinate must be finite");
}
export function timeAt(timing, index) {
  finite(index);
  const result = timing.origin + index * timing.interval;
  finite(result);
  return result;
}
export function fractionalIndex(timing, time) {
  finite(time);
  const result = (time - timing.origin) / timing.interval;
  finite(result);
  return result;
}
export function nearestIndex(timing, count, time) {
  countCheck(count);
  const index = Math.round(fractionalIndex(timing, time));
  return count ? Math.max(0, Math.min(count - 1, index)) : null;
}
export function firstAtOrAfter(timing, count, time) {
  countCheck(count);
  let i = Math.max(0, Math.min(count, Math.ceil(fractionalIndex(timing, time))));
  if (i > 0 && timeAt(timing, i - 1) >= time) i--;
  if (i < count && timeAt(timing, i) < time) i++;
  return i >= count ? null : i;
}
export function lastAtOrBefore(timing, count, time) {
  countCheck(count);
  let i = Math.max(-1, Math.min(count - 1, Math.floor(fractionalIndex(timing, time))));
  if (i + 1 < count && timeAt(timing, i + 1) <= time) i++;
  if (i >= 0 && timeAt(timing, i) > time) i--;
  return i < 0 ? null : i;
}
export function timingExtent(timing, count) {
  countCheck(count);
  return Object.freeze({ first: count ? timeAt(timing, 0) : null, last: count ? timeAt(timing, count - 1) : null,
    span: count ? (count - 1) * timing.interval : 0, duration: count * timing.interval });
}
