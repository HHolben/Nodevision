// Nodevision/ApplicationSystem/public/DeviceManagement/MicrophoneCapabilities.mjs
// Retain only non-identifying browser-reported microphone configuration hints.
export function microphoneCapabilities(track) {
  let capabilities;
  try { capabilities = track?.getCapabilities?.(); } catch { return Object.freeze({}); }
  if (!capabilities || typeof capabilities !== 'object') return Object.freeze({});
  const result = {};
  for (const [name, ceiling] of [['channelCount', 32], ['sampleRate', 768000]]) {
    const range = capabilities[name];
    if (range && Number.isFinite(range.min) && Number.isFinite(range.max) && range.min >= 1 && range.max <= ceiling && range.min <= range.max) {
      result[name] = Object.freeze({ min:range.min, max:range.max });
    }
  }
  for (const name of ['echoCancellation', 'noiseSuppression', 'autoGainControl']) {
    const values = capabilities[name];
    if (Array.isArray(values) && values.length && values.every(value => typeof value === 'boolean')) result[name] = Object.freeze([...new Set(values)]);
  }
  return Object.freeze(result);
}
