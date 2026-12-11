// Offline analysis of an explicitly selected capture. This tool never opens an instrument.
import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { decodeReferenceCapture } from './convert_dpo2004b_reference.mjs';

export function analyzeReferenceCapture(capture) {
  const { waveform: wave } = decodeReferenceCapture(capture);
  const { raw, volts, frames, calibration } = wave;
  const bits = 8 * calibration.bytesPerPoint, signed = calibration.format === 'RI';
  const low = signed ? -(2 ** (bits - 1)) : 0, high = signed ? 2 ** (bits - 1) - 1 : 2 ** bits - 1;
  let min = Infinity, max = -Infinity, sum = 0, atLow = 0, atHigh = 0;
  for (let i = 0; i < frames; i++) {
    min = Math.min(min, volts[i]); max = Math.max(max, volts[i]); sum += volts[i];
    if (raw[i] === low) atLow++; if (raw[i] === high) atHigh++;
  }
  const mean = sum / frames;
  if (!Number.isFinite(mean)) throw Error('Signal statistics overflowed.');
  let first, last, crossings = 0;
  for (let i = 1; i < frames; i++) {
    if (volts[i - 1] <= mean && volts[i] > mean) {
      const position = i - 1 + (mean - volts[i - 1]) / (volts[i] - volts[i - 1]);
      if (first === undefined) first = position;
      last = position; crossings++;
    }
  }
  const frequency = crossings >= 3 ? (crossings - 1) / ((last - first) * calibration.xIncrement) : null;
  return { kind: 'nodevision.dpo2004b-offline-analysis', version: 1, identity: capture.identity, acquisitionCount: capture.acquisitionCount,
    channel: wave.channel, frames, sampleIntervalSeconds: calibration.xIncrement, timeOriginSeconds: calibration.xZero,
    lastSampleSeconds: calibration.xZero + (frames - 1) * calibration.xIncrement,
    transferWindow: capture.transferWindow ?? null, minVolts: min, maxVolts: max, peakToPeakVolts: max - min, meanVolts: mean,
    risingMeanCrossings: crossings, estimatedFrequencyHz: Number.isFinite(frequency) ? frequency : null,
    sourceCodeRails: { low, high, samplesAtLow: atLow, samplesAtHigh: atHigh },
    limitations: 'Offline estimate for a periodic trace only; noise, clipping, aliasing, probe settings and a partial record can invalidate it. Identity and calibration are not authenticated. Rail-code absence does not establish an unclipped analog input.' };
}

async function main() {
  if (process.argv.length !== 3) throw Error('Usage: node analyze_dpo2004b_reference.mjs CAPTURE.json');
  const path = process.argv[2], info = await stat(path);
  if (!info.isFile() || info.size > 12 * 1024 * 1024) throw Error('Capture must be a bounded regular file.');
  const capture = JSON.parse(await readFile(path, 'utf8'));
  console.log(JSON.stringify(analyzeReferenceCapture(capture), null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main().catch(error => { console.error(error.message); process.exitCode = 1; });
