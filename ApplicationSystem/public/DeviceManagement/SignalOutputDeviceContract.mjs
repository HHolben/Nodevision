// A capability contract for model-specific output adapters. This validates
// descriptions only; it neither discovers nor authorizes physical hardware.
export const instrumentOutputOperations = Object.freeze(['identify', 'inspect-capabilities', 'configuration', 'upload', 'enable-output', 'disable-output', 'verify-output']);
export function validateOutputCapabilities(value) {
  if (!value || !['manufacturer','model','firmware'].every(key => typeof value[key] === 'string' && value[key].trim()) || !['channels','waveformTypes','loads','modes'].every(key => Array.isArray(value[key]) && value[key].length > 0 && value[key].every(item => typeof item === 'string' && item.trim())) || !Number.isSafeInteger(value.maxSamples) || value.maxSamples < 1 || !Number.isSafeInteger(value.bits) || value.bits < 1 || value.bits > 32 || ![value.minSampleRate,value.maxSampleRate,value.minVoltage,value.maxVoltage,value.maxVpp].every(Number.isFinite) || value.minSampleRate <= 0 || value.maxSampleRate < value.minSampleRate || value.maxVoltage <= value.minVoltage || value.maxVpp <= 0 || value.maxVpp > value.maxVoltage - value.minVoltage) throw Error('Invalid output device capabilities.');
  return Object.freeze({ ...value, channels:Object.freeze([...value.channels]), waveformTypes:Object.freeze([...value.waveformTypes]), loads:Object.freeze([...value.loads]), modes:Object.freeze([...value.modes]) });
}
