// Convert an explicitly acquired reference capture using Nodevision's existing calibrated waveform and WAV components.
import { createHash } from 'node:crypto';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { decodeTekDpo2000bWaveform } from '../../ApplicationSystem/Instrumentation/TekDpo2000bWaveform.mjs';
import { createEngineeringWaveform } from '../../ApplicationSystem/Instrumentation/EngineeringWaveform.mjs';
import { convertScopeForWav } from '../../ApplicationSystem/Instrumentation/ScopeWavConversion.mjs';
import { encodeWav } from '../../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';

export function decodeReferenceCapture(capture) {
  if (!capture || capture.kind !== 'nodevision.dpo2004b-reference-capture' || capture.version !== 1 ||
      capture.identity?.manufacturer?.toUpperCase() !== 'TEKTRONIX' || capture.identity?.model?.toUpperCase() !== 'DPO2004B' ||
      typeof capture.blockBase64 !== 'string' || capture.blockBase64.length > 10_666_800 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(capture.blockBase64)) throw Error('Invalid DPO2004B reference capture.');
  const bytes = Buffer.from(capture.blockBase64, 'base64'), waveform = decodeTekDpo2000bWaveform(bytes, capture.preamble);
  const engineering = createEngineeringWaveform({ samples: waveform.volts, interval: waveform.calibration.xIncrement,
    origin: waveform.calibration.xZero, channel: waveform.channel, metadata: { calibration: waveform.calibration } });
  return { waveform, engineering };
}

export function convertReferenceCapture(capture, options) {
  const { waveform, engineering } = decodeReferenceCapture(capture);
  const converted = convertScopeForWav([engineering], { ...options, synchronization: 'single-channel' });
  const wav = Buffer.from(encodeWav(converted.recording)), wavSha256 = createHash('sha256').update(wav).digest('hex');
  const bits = 8 * waveform.calibration.bytesPerPoint, signed = waveform.calibration.format === 'RI';
  const low = signed ? -(2 ** (bits - 1)) : 0, high = signed ? 2 ** (bits - 1) - 1 : 2 ** bits - 1;
  let minCode = high, maxCode = low, atLow = 0, atHigh = 0;
  for (const code of waveform.raw) { minCode = Math.min(minCode, code); maxCode = Math.max(maxCode, code); if (code === low) atLow++; if (code === high) atHigh++; }
  const manifest = { ...converted.metadata, wavSha256, sourceDevice: 'Tektronix DPO2004B reference capture', instrumentIdentity: capture.identity,
    acquisitionCount: capture.acquisitionCount, instrumentCalibration: waveform.calibration, triggerRelationship: 'not independently verified',
    ...(capture.transferWindow ? { transferWindow: capture.transferWindow } : {}),
    sourceAdc: { minCode, maxCode, lowCode: low, highCode: high, samplesAtLowCode: atLow, samplesAtHighCode: atHigh,
      note: 'Rail codes may indicate saturation; their absence does not establish that the analog input was unclipped.' },
    note: 'Reference capture and calibration metadata are not authenticated; retain the raw capture and verify on the instrument.' };
  return { wav, manifest, waveform };
}

async function main() {
  const args = process.argv.slice(2), values = {};
  if (args.length !== 12) throw Error('Usage: node convert_dpo2004b_reference.mjs --capture INPUT.json --output NEW.wav --manifest NEW.json --volts-full-scale VOLTS --rate HZ --rate-mode preserve|resample');
  for (let i = 0; i < args.length; i += 2) {
    if (!['--capture', '--output', '--manifest', '--volts-full-scale', '--rate', '--rate-mode'].includes(args[i]) || Object.hasOwn(values, args[i])) throw Error('Invalid conversion arguments.');
    values[args[i]] = args[i + 1];
  }
  if (new Set([values['--capture'], values['--output'], values['--manifest']].map(path => resolve(path))).size !== 3 ||
      !['preserve', 'resample'].includes(values['--rate-mode'])) throw Error('Choose distinct paths and an explicit rate mode.');
  const info = await stat(values['--capture']);
  if (!info.isFile() || info.size > 12 * 1024 * 1024) throw Error('Capture must be a bounded regular file.');
  const capture = JSON.parse(await readFile(values['--capture'], 'utf8'));
  const { wav, manifest } = convertReferenceCapture(capture, { unitsPerFullScale: Number(values['--volts-full-scale']), destinationRate: Number(values['--rate']), rateMode: values['--rate-mode'] });
  await writeFile(values['--output'], wav, { flag: 'wx', mode: 0o600 });
  try { await writeFile(values['--manifest'], `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx', mode: 0o600 }); }
  catch (error) { throw new Error(`WAV was written but the manifest was not; preserve or remove the WAV deliberately: ${error.message}`); }
  console.log(`Wrote ${values['--output']} and ${values['--manifest']}; import explicitly into Nodevision.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main().catch(error => { console.error(error.message); process.exitCode = 1; });
