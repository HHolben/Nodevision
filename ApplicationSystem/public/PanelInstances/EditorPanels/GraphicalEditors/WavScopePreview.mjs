// Calibrated oscilloscope samples remain measurement data; this view never
// converts them into PCM or alters the owning WAV document.
import { createChannel, channelPhysical } from '../../Common/Waveform/Channel.mjs';
import { createWaveformViewport } from '../../Common/Waveform/Viewport/Viewport.mjs';
import { validateTekDpo2000bPreamble } from '../../../Instrumentation/TekDpo2000bWaveform.mjs';

export function scopePreviewChannel(result, inspectionId, owner) {
  if (!result || result.inspectionId !== inspectionId || !owner || result.documentId !== owner.documentId || result.documentRevision !== owner.documentRevision || !result.identity || !result.metadata || !Array.isArray(result.raw)) throw Error('Invalid released waveform or document ownership.');
  const meta = result.metadata; validateTekDpo2000bPreamble(meta);
  const limit = 2 ** (meta.bytesPerPoint * 8), min = meta.format === 'RI' ? -limit / 2 : 0, max = meta.format === 'RI' ? limit / 2 - 1 : limit - 1;
  if (meta.channel !== 'CH1' || meta.points > 100000 || result.raw.length !== meta.points || result.raw.some(value => !Number.isInteger(value) || value < min || value > max)) throw Error('Invalid released waveform samples.');
  return createChannel({ id: 'scope-ch1', name: 'CH1', samples: Float64Array.from(result.raw), ownership: 'transfer',
    timing: { interval: meta.xIncrement, origin: meta.xZero }, calibration: { multiplier: meta.yMultiplier, physicalOffset: meta.yZero - meta.yOffset * meta.yMultiplier, unit: 'V' },
    metadata: { instrument: result.identity, waveform: meta } });
}

export function mountScopePreview(host, result, inspectionId, owner) {
  const channel = scopePreviewChannel(result, inspectionId, owner);
  const section = document.createElement('section'); section.dataset.wavScopePreview = ''; section.style.cssText = 'width:100%;min-width:0;overflow-x:auto';
  const heading = document.createElement('h3'); heading.textContent = 'CH1 oscilloscope waveform';
  const summary = document.createElement('p'); summary.textContent = `${channel.count} samples · ${channel.timing.interval} s between samples · first sample ${channel.timing.origin} s · voltage in V. This calibrated preview does not change the WAV file.`;
  const canvas = document.createElement('canvas'); canvas.setAttribute('aria-label', 'Calibrated oscilloscope CH1 waveform'); canvas.style.cssText = 'width:100%;min-width:360px;display:block';
  section.append(heading, summary, canvas); host.append(section);
  const viewport = createWaveformViewport({ canvas, host: section, channel });
  return () => { viewport.dispose(); section.remove(); };
}

// Preserve a released measurement as a separately identified source. This is
// not calibration inferred from an ordinary WAV or an imported manifest.
export function createScopeOutputSource(result, inspectionId, owner) {
  const channel = scopePreviewChannel(result, inspectionId, owner);
  const samples = Float64Array.from({length:channel.count}, (_, index) => channelPhysical(channel,index));
  return Object.freeze({ count:samples.length, copySamples:()=>samples.slice(), sampleRate:1/channel.timing.interval, origin:channel.timing.origin, name:'Released calibrated oscilloscope CH1', valid:()=>owner.valid() });
}
