// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/ScientificCsv/CsvTiming.mjs
// This module validates explicit and supplied uniform scientific waveform timing using a scale-aware tolerance and relative seconds.
export const timeUnits = Object.freeze({ s: 1, ms: 1e-3, us: 1e-6, ns: 1e-9 });
export function finiteNumber(value, line, column) {
  if (value === undefined || !String(value).trim() || !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(String(value).trim())) throw new Error(`Row ${line}, column ${column + 1}: expected a finite number`);
  const number = Number(value); if (!Number.isFinite(number)) throw new Error(`Row ${line}, column ${column + 1}: number is not finite`); return number;
}
export function suppliedTiming(config) {
  const hasRate = config.sampleRate !== undefined && config.sampleRate !== '', hasInterval = config.sampleInterval !== undefined && config.sampleInterval !== '';
  if (hasRate === hasInterval) throw new Error('Supply exactly one sample rate or sample interval');
  const value = Number(hasRate ? config.sampleRate : config.sampleInterval), scale = timeUnits[config.intervalUnit || 's'];
  if (!Number.isFinite(value) || value <= 0 || !scale) throw new Error('Sample rate or interval must be positive and finite');
  const interval = hasRate ? 1 / value : value * scale, origin = Number(config.origin ?? 0) * (timeUnits[config.originUnit || 's'] || NaN);
  if (!Number.isFinite(interval) || interval <= 0 || !Number.isFinite(1 / interval) || !Number.isFinite(origin) || origin + interval <= origin) throw new Error('Timing cannot be represented at this origin');
  return { interval, origin };
}
export function validateTimePoint(time, origin, interval, index, line) {
  const expected = origin + index * interval, magnitude = Math.max(Math.abs(time), Math.abs(expected), Math.abs(origin));
  const rounding = 16 * Number.EPSILON * magnitude, tolerance = Math.max(interval * 1e-6, rounding);
  if (!Number.isFinite(expected) || rounding >= interval * .01 || (index && expected <= origin)) throw new Error(`Row ${line}: timestamp precision cannot represent the sample interval`);
  if (Math.abs(time - expected) > tolerance) throw new Error(`Row ${line}: nonuniform timestamps exceed tolerance`);
  return tolerance;
}
