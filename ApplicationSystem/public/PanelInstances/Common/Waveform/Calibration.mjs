// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Calibration.mjs
// This module describes affine raw-to-physical amplitude calibration and converts sample values and ranges without changing source data.

export function createCalibration({ rawOffset = 0, multiplier = 1, physicalOffset = 0, unit = "" } = {}) {
  if (![rawOffset, multiplier, physicalOffset].every(Number.isFinite) || typeof unit !== "string") throw new TypeError("Invalid calibration");
  return Object.freeze({ rawOffset, multiplier, physicalOffset, unit });
}
export function physicalValue(calibration, raw) {
  if (!Number.isFinite(raw)) throw new RangeError("Raw amplitude must be finite");
  const result = (raw - calibration.rawOffset) * calibration.multiplier + calibration.physicalOffset;
  if (!Number.isFinite(result)) throw new RangeError("Calibrated amplitude must be finite");
  return result;
}
export function physicalRange(calibration, min, max) {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) throw new RangeError("Invalid amplitude range");
  const a = physicalValue(calibration, min), b = physicalValue(calibration, max);
  return Object.freeze({ min: Math.min(a, b), max: Math.max(a, b) });
}
