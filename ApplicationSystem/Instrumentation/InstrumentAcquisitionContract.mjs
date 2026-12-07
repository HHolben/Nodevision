// Nodevision/ApplicationSystem/Instrumentation/InstrumentAcquisitionContract.mjs
// This module validates bounded simulated oscilloscope configuration without assuming a physical instrument protocol.

import { validateAcquisitionConfig } from '../public/DeviceManagement/SampledSignalContract.mjs';

export function validateSimulatedOscilloscope(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !['sampleRate', 'maxFrames', 'channels', 'trigger'].includes(key))) throw new TypeError('Invalid oscilloscope configuration');
  const { sampleRate, maxFrames, channels, trigger } = input;
  if (!Number.isSafeInteger(sampleRate) || sampleRate < 1 || sampleRate > 768000) throw new TypeError('Invalid simulated sample rate');
  if (!Array.isArray(channels) || !channels.length || channels.length > 8 || !trigger || Object.keys(trigger).some(key => !['mode', 'thresholdVolts', 'pretriggerFrames', 'timeoutFrames'].includes(key)) || !['immediate', 'rising', 'falling'].includes(trigger.mode)) throw new TypeError('Invalid simulated trigger');
  const edge = trigger.mode !== 'immediate';
  if (edge && (!Number.isFinite(trigger.thresholdVolts) || !Number.isSafeInteger(trigger.pretriggerFrames) || trigger.pretriggerFrames < 0 || trigger.pretriggerFrames >= maxFrames || !Number.isSafeInteger(trigger.timeoutFrames) || trigger.timeoutFrames < 1 || trigger.timeoutFrames > 1000000)) throw new TypeError('Invalid simulated trigger');
  if (!edge && Object.keys(trigger).length !== 1) throw new TypeError('Immediate triggering takes no edge settings');
  const sources = channels.map(channel => {
    if (!channel || typeof channel !== 'object' || Object.keys(channel).some(key => !['id', 'amplitudeVolts', 'offsetVolts', 'frequencyHz', 'phaseDegrees'].includes(key)) ||
      typeof channel.id !== 'string' || !channel.id || !Number.isFinite(channel.amplitudeVolts) || Math.abs(channel.amplitudeVolts) > 1e6 ||
      !Number.isFinite(channel.offsetVolts) || Math.abs(channel.offsetVolts) > 1e6 || !Number.isFinite(channel.frequencyHz) || channel.frequencyHz < 0 || channel.frequencyHz > sampleRate / 2 || !Number.isFinite(channel.phaseDegrees ?? 0) || Math.abs(channel.phaseDegrees ?? 0) > 360000) throw new TypeError('Invalid simulated voltage channel');
    return Object.freeze({ ...channel, phaseDegrees: channel.phaseDegrees ?? 0 });
  });
  const acquisition = validateAcquisitionConfig({ sampleRate, maxFrames, channelIds: sources.map(channel => channel.id), unit: 'V', mode: 'finite', encoding: edge ? 'float64' : 'float32', ...(edge ? { timing: { interval: 1 / sampleRate, origin: -trigger.pretriggerFrames / sampleRate } } : {}) });
  return Object.freeze({ acquisition, trigger: Object.freeze({ ...trigger }), channels: Object.freeze(sources),
    calibrations: Object.freeze(sources.map(channel => Object.freeze({ channelId: channel.id, kind: 'synthetic', unit: 'V', gain: channel.amplitudeVolts, offsetVolts: channel.offsetVolts }))),
    calibration: Object.freeze({ kind: 'synthetic', unit: 'V', gain: 1, offsetVolts: 0 }) });
}
