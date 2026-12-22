// Nodevision/ApplicationSystem/Instrumentation/TekDpo2000bWaveform.mjs
// This module decodes bounded DPO2000B binary waveform blocks with explicit time and voltage calibration.

export function validateTekDpo2000bPreamble(preamble) {
  const { points, bytesPerPoint, format, byteOrder, xIncrement, xZero, yMultiplier, yOffset, yZero, channel, pointOffset = 0, xUnit, yUnit, pointFormat } = preamble || {};
  if (!Number.isSafeInteger(points) || points < 1 || points > 4_000_000 || ![1, 2].includes(bytesPerPoint) || !['RI', 'RP'].includes(format) || !['MSB', 'LSB'].includes(byteOrder) || !/^CH[1-4]$/.test(channel || '') || xUnit !== 's' || yUnit !== 'V' || pointFormat !== 'Y' || pointOffset !== 0 || ![xIncrement, xZero, yMultiplier, yOffset, yZero].every(Number.isFinite) || xIncrement <= 0 || !Number.isFinite(1 / xIncrement) || !Number.isFinite(xZero + (points - 1) * xIncrement) || yMultiplier === 0) throw Error('Unsupported or invalid oscilloscope waveform preamble.');
}

export function decodeTekDpo2000bWaveform(block, preamble) {
  validateTekDpo2000bPreamble(preamble);
  if (!(block instanceof Uint8Array)) throw Error('Invalid oscilloscope waveform block.');
  const { points, bytesPerPoint, format, byteOrder, xIncrement, xZero, yMultiplier, yOffset, yZero, channel, pointOffset = 0, xUnit, yUnit } = preamble;
  if (block[0] !== 35) {
    const start = new TextDecoder().decode(block.subarray(0, 7)).toUpperCase();
    const prefix = [':CURVE ', ':CURV ', 'CURVE ', 'CURV '].find(candidate => start.startsWith(candidate));
    if (!prefix) throw Error('Invalid waveform response header.');
    block = block.subarray(prefix.length);
  }
  if (block.length < 3 || block[0] !== 35 || block[1] < 49 || block[1] > 57) throw Error('Invalid definite-length waveform block.');
  const digits = block[1] - 48, start = 2 + digits;
  if (block.length < start) throw Error('Incomplete waveform block header.');
  let length = 0;
  for (let i = 2; i < start; i++) { if (block[i] < 48 || block[i] > 57) throw Error('Invalid waveform block length.'); length = length * 10 + block[i] - 48; }
  const end = start + length;
  if (length !== points * bytesPerPoint || end > block.length || (block.length !== end && !(block.length === end + 1 && block[end] === 10) && !(block.length === end + 2 && block[end] === 13 && block[end + 1] === 10))) throw Error('Incomplete or inconsistent waveform block.');
  const view = new DataView(block.buffer, block.byteOffset + start, length), raw = new Int32Array(points), volts = new Float64Array(points);
  for (let i = 0; i < points; i++) {
    raw[i] = bytesPerPoint === 1 ? (format === 'RI' ? view.getInt8(i) : view.getUint8(i)) : (format === 'RI' ? view.getInt16(i * 2, byteOrder === 'LSB') : view.getUint16(i * 2, byteOrder === 'LSB'));
    volts[i] = (raw[i] - yOffset) * yMultiplier + yZero;
    if (!Number.isFinite(volts[i])) throw Error('Non-finite calibrated voltage.');
  }
  return Object.freeze({ channel, unit: 'V', raw, volts, sampleRate: 1 / xIncrement, frames: points,
    calibration: Object.freeze({ xUnit, yUnit, xIncrement, xZero, yMultiplier, yOffset, yZero, pointOffset, bytesPerPoint, format, byteOrder }) });
}
