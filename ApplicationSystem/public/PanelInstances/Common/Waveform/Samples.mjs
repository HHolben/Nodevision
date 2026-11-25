// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Samples.mjs
// This module validates and privately stores numerical waveform samples, and provides bounded access without exposing the owned sample array.

const storage = new WeakMap();
const types = new Set([Int8Array, Uint8Array, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array]);

export function createSamples(values, { ownership = "copy" } = {}) {
  if (!values || !types.has(values.constructor)) throw new TypeError("Unsupported sample array");
  if (ownership !== "copy" && ownership !== "transfer") throw new TypeError("Invalid sample ownership");
  if (values instanceof Float32Array || values instanceof Float64Array) {
    for (const value of values) if (!Number.isFinite(value)) throw new RangeError("Samples must be finite");
  }
  const data = ownership === "copy" ? values.slice() : values;
  const samples = Object.freeze({ length: data.length, type: data.constructor.name });
  storage.set(samples, data);
  return samples;
}

export function rawSample(samples, index) {
  const data = storage.get(samples);
  if (!data) throw new TypeError("Invalid sample storage");
  if (!Number.isSafeInteger(index) || index < 0 || index >= data.length) throw new RangeError("Sample index out of range");
  const value = data[index];
  if (!Number.isFinite(value)) throw new RangeError("Sample is not finite");
  return value;
}

// Scan an owned range without exposing its typed array or repeating the storage lookup.
export function sampleRangeExtrema(samples, start, end) {
  const data = storage.get(samples);
  if (!data) throw new TypeError("Invalid sample storage");
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end > data.length || start >= end) {
    throw new RangeError("Sample range out of bounds");
  }
  let min = Infinity, max = -Infinity;
  for (let index = start; index < end; index++) {
    const value = data[index];
    if (!Number.isFinite(value)) throw new RangeError("Sample is not finite");
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return { min, max };
}

export function copySamples(samples) {
  const data = storage.get(samples);
  if (!data) throw new TypeError("Invalid sample storage");
  return data.slice();
}
