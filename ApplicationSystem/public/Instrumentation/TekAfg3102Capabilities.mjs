// Original AFG3102 only. These are documented instrument characteristics,
// not permission to operate a physical output.
export const tekAfg3102Capabilities = Object.freeze({
  manufacturer: 'TEKTRONIX', model: 'AFG3102', channels: Object.freeze(['CH1', 'CH2']),
  minimumPoints: 2, maximumPoints: 131072, resolutionBits: 14,
  arbitraryFrequencyHz: Object.freeze({ minimum: 0.001, maximumContinuous: 50e6, maximumBurst: 25e6 }),
  internalDacRates: Object.freeze([{ maximumPoints: 16384, samplesPerSecond: 1e9 }, { maximumPoints: 131072, samplesPerSecond: 250e6 }].map(Object.freeze)),
  editMemory: 'shared', nonvolatileUserWaveforms: 4,
  loads: Object.freeze(['1 to 10000 ohms', 'high impedance']),
  modes: Object.freeze(['continuous', 'burst'])
});

export function classifyAfg3102Identity(identity) {
  if (!identity || typeof identity.manufacturer !== 'string' || typeof identity.model !== 'string') return false;
  return identity.manufacturer.toUpperCase() === 'TEKTRONIX' && identity.model.toUpperCase() === 'AFG3102';
}
