// Nodevision/ApplicationSystem/Instrumentation/EngineeringWaveform.mjs
// This contract retains calibrated engineering samples and arbitrary regular timing independently of audio rates.

export function createEngineeringWaveform({ samples, interval, origin = 0, channel, unit = 'V', metadata = {} }) {
  if (!(samples instanceof Float32Array || samples instanceof Float64Array) || samples.length < 1 || samples.length > 4_000_000 ||
      !Number.isFinite(interval) || interval <= 0 || !Number.isFinite(origin) || !Number.isFinite(origin + (samples.length - 1) * interval) ||
      typeof channel !== 'string' || !channel || channel.length > 128 || unit !== 'V' || !metadata || typeof metadata !== 'object') throw TypeError('Invalid engineering waveform.');
  const copy = Float64Array.from(samples);
  for (const value of copy) if (!Number.isFinite(value)) throw TypeError('Waveform samples must be finite.');
  return Object.freeze({ samples: copy, interval, origin, channel, unit, metadata: Object.freeze({ ...metadata }) });
}

export function engineeringTime(waveform, index) {
  if (!Number.isInteger(index) || index < 0 || index >= waveform.samples.length) throw RangeError('Sample index out of range.');
  return waveform.origin + index * waveform.interval;
}

export function engineeringWaveformCsv(waveform) {
  const quote = value => `"${String(value).replaceAll('"', '""')}"`;
  const rows = ['channel,time_s,voltage_V'];
  for (let i = 0; i < waveform.samples.length; i++) rows.push(`${quote(waveform.channel)},${engineeringTime(waveform, i)},${waveform.samples[i]}`);
  return `${rows.join('\r\n')}\r\n`;
}

export function engineeringWaveformsCsv(waveforms) {
  if (!Array.isArray(waveforms) || !waveforms.length || waveforms.length > 8 || waveforms.some(waveform => waveform.samples.length !== waveforms[0].samples.length || waveform.interval !== waveforms[0].interval || waveform.origin !== waveforms[0].origin)) throw TypeError('Synchronized waveforms must share timing and sample count.');
  return waveforms.map((waveform, index) => { const csv = engineeringWaveformCsv(waveform); return index ? csv.slice(csv.indexOf('\r\n') + 2) : csv; }).join('');
}
