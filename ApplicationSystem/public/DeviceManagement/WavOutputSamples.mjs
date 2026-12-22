import { parseWavFormat } from '../PanelInstances/Common/Waveform/Wav/WavFormat.mjs';

// Produce a mono WAV by copying the source codes, without normalization or
// quantization. The source remains untouched, including for float PCM.
export function sliceWavOutput(bytes, { channel = null, first = 0, last } = {}) {
  const f = parseWavFormat(bytes);
  if (last === undefined) last = f.frames;
  if (channel !== null && (!Number.isSafeInteger(channel) || channel < 0 || channel >= f.channels)) throw Error('Select an available source channel.');
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first < 0 || last > f.frames || first >= last) throw Error('Select a non-empty WAV interval.');
  const width = f.bits / 8, channels = channel === null ? f.channels : 1, align = channels * width, size = (last-first) * align, fmtLength = f.fmt.length, fmtPadding = fmtLength % 2, dataHeader = 20 + fmtLength + fmtPadding, dataStart = dataHeader + 8;
  const out = new ArrayBuffer(dataStart + size + size % 2), view = new DataView(out), dst = new Uint8Array(out), src = new Uint8Array(f.view.buffer, f.view.byteOffset, f.view.byteLength);
  const tag = (offset, value) => { for (let i = 0; i < value.length; i++) view.setUint8(offset+i, value.charCodeAt(i)); };
  tag(0,'RIFF'); view.setUint32(4,out.byteLength-8,true); tag(8,'WAVE'); tag(12,'fmt '); view.setUint32(16,fmtLength,true); dst.set(src.subarray(f.fmt.start,f.fmt.start+fmtLength),20);
  if (channel !== null) { view.setUint16(22,1,true); view.setUint32(28,f.rate*width,true); view.setUint16(32,width,true); if (f.format === 0xfffe) view.setUint32(40,0,true); }
  tag(dataHeader,'data'); view.setUint32(dataHeader+4,size,true);
  if (channel === null) dst.set(src.subarray(f.data.start+first*f.align,f.data.start+last*f.align),dataStart);
  else for (let i = first; i < last; i++) dst.set(src.subarray(f.data.start+i*f.align+channel*width,f.data.start+i*f.align+(channel+1)*width), dataStart+(i-first)*width);
  return out;
}
export const extractWavOutputChannel = (bytes, channel) => sliceWavOutput(bytes, { channel });

export function normalizedWavOutputRange(bytes, channel, first, last) {
  const f = parseWavFormat(bytes);
  if (!Number.isSafeInteger(channel) || channel < 0 || channel >= f.channels || !Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first < 0 || last > f.frames || first >= last) throw Error('Select a valid WAV channel and interval.');
  const values = new Float64Array(last-first), width = f.bits/8;
  for (let frame = first; frame < last; frame++) {
    const p = f.data.start + frame*f.align + channel*width; let sample;
    if (f.encoding === 3) sample = f.bits === 32 ? f.view.getFloat32(p,true) : f.view.getFloat64(p,true);
    else if (f.bits === 8) sample = (f.view.getUint8(p)-128)/128;
    else if (f.bits === 16) sample = f.view.getInt16(p,true)/32768;
    else if (f.bits === 24) sample = ((f.view.getUint8(p) | f.view.getUint8(p+1)<<8 | f.view.getUint8(p+2)<<16)<<8>>8)/8388608;
    else sample = f.view.getInt32(p,true)/2147483648;
    if (!Number.isFinite(sample)) throw Error('The source contains an invalid sample.'); values[frame-first] = sample;
  }
  return values;
}
