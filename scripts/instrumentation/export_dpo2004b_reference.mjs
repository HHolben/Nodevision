// Offline explicit export of raw and calibrated data from a reference capture; no hardware access.
import { createWriteStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { once } from 'node:events';
import { decodeReferenceCapture } from './convert_dpo2004b_reference.mjs';

if (process.argv.length !== 4) throw Error('Usage: node export_dpo2004b_reference.mjs CAPTURE.json NEW.csv');
const [, , input, output] = process.argv;
const info = await stat(input);
if (!info.isFile() || info.size > 12 * 1024 * 1024) throw Error('Capture must be a bounded regular file.');
const capture = JSON.parse(await readFile(input, 'utf8'));
const { waveform, engineering } = decodeReferenceCapture(capture);
const out = createWriteStream(output, { flags: 'wx', mode: 0o600 });
try {
  await once(out, 'open');
  if (!out.write('frame,time_s,raw_code,voltage_V\n')) await once(out, 'drain');
  for (let offset = 0; offset < waveform.frames; offset += 2048) {
    let text = '';
    for (let i = offset; i < Math.min(offset + 2048, waveform.frames); i++) text += `${i},${engineering.origin + i * engineering.interval},${waveform.raw[i]},${waveform.volts[i]}\n`;
    if (!out.write(text)) await once(out, 'drain');
  }
  out.end(); await once(out, 'finish');
  console.log(`Wrote ${waveform.frames} raw and calibrated samples to ${output}. Trigger relationship remains unverified.`);
} catch (error) { out.destroy(); throw error; }
