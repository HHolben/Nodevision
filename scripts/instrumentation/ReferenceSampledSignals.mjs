// Convert explicitly supplied reference files into existing DMS sample batches; this is not a live provider or authorization.
import { inspectPcm16RecordingFile } from '../../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/Pcm16RecordingWriter.mjs';
import { validateAcquisitionConfig, validateSampleBatch } from '../../ApplicationSystem/public/DeviceManagement/SampledSignalContract.mjs';
import { decodeReferenceCapture } from './convert_dpo2004b_reference.mjs';

function batch(config, channels) {
  const value = { sequence: 0, startFrame: 0, sampleRate: config.sampleRate, unit: config.unit, encoding: config.encoding, channelIds: [...config.channelIds], channels };
  validateSampleBatch(value, config, 0, 0);
  return value;
}

export function sampledSignalFromPcm16Wav(bytes, channelIds) {
  const wav = inspectPcm16RecordingFile(bytes);
  if (!Array.isArray(channelIds) || channelIds.length !== wav.channels) throw TypeError('A channel ID is required for each WAV channel.');
  const config = validateAcquisitionConfig({ sampleRate: wav.rate, channelIds, unit: 'normalized', mode: 'finite', maxFrames: wav.frames, encoding: 'float32' });
  const channels = Array.from({ length: wav.channels }, (_, channel) => Float32Array.from({ length: wav.frames }, (_, frame) => wav.view.getInt16(wav.data.start + frame * wav.align + channel * 2, true) / 32768));
  return { config, sampleBatch: batch(config, channels), metadata: { source: 'explicit PCM16 WAV file', physicalOrigin: 'not established' } };
}

export function sampledSignalFromTekReference(capture, channelId) {
  const { waveform, engineering } = decodeReferenceCapture(capture);
  const config = validateAcquisitionConfig({ sampleRate: 1 / engineering.interval, channelIds: [channelId], unit: 'V', mode: 'finite', maxFrames: engineering.samples.length,
    encoding: 'float64', timing: { interval: engineering.interval, origin: engineering.origin } });
  return { config, sampleBatch: batch(config, [engineering.samples.slice()]), metadata: { instrumentIdentity: capture.identity, acquisitionCount: capture.acquisitionCount,
    channel: waveform.channel, calibration: waveform.calibration, triggerRelationship: 'not independently verified', rawCodes: waveform.raw.slice(), authority: 'not established' } };
}
