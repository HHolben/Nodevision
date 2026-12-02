// Nodevision/ApplicationSystem/public/DeviceManagement/Descriptor.mjs
// This module normalizes and validates device descriptors and provides JSON serialization.

import { DEVICE_SCHEMA } from './Schema.mjs';
import { copyJson, validateValue } from './ValidateValue.mjs';

function unique(values, path) {
  if (new Set(values).size !== values.length) throw new TypeError(`${path}: duplicate identifier`);
}

function validateChannel(channel, path) {
  for (const field of ['range', 'operatingLimits']) {
    const range = channel[field];
    if (range && range.min !== undefined && range.max !== undefined && range.min > range.max) throw new TypeError(`${path}.${field}: minimum exceeds maximum`);
  }
  if (channel.range && channel.operatingLimits) {
    const { min, max } = channel.range;
    const limits = channel.operatingLimits;
    if ((min !== undefined && limits.min !== undefined && min < limits.min) ||
        (max !== undefined && limits.max !== undefined && max > limits.max)) {
      throw new TypeError(`${path}.range: exceeds operating limits`);
    }
  }
  for (const field of ['resolution']) if (channel[field] !== undefined && channel[field] <= 0) throw new TypeError(`${path}.${field}: must be positive`);
  for (const field of ['sampleRate', 'updateRate']) if (channel.timing?.[field] !== undefined && channel.timing[field] <= 0) throw new TypeError(`${path}.timing.${field}: must be positive`);
  for (const field of ['bitDepth', 'channelCount']) if (channel.representation[field] !== undefined && (!Number.isInteger(channel.representation[field]) || channel.representation[field] <= 0)) throw new TypeError(`${path}.representation.${field}: must be a positive integer`);
  if (channel.timing?.mode === 'event' && channel.timing.sampleRate !== undefined) throw new TypeError(`${path}.timing: event timing cannot have a sample rate`);
  for (const capability of channel.capabilities) {
    const input = /^(acquisition|monitoring)\./.test(capability.id);
    const output = /^(transmission|generation|actuation)\./.test(capability.id);
    if ((input && channel.direction === 'output') || (output && channel.direction === 'input')) {
      throw new TypeError(`${path}.capabilities: ${capability.id} contradicts direction`);
    }
  }
  unique(channel.capabilities.map(item => `${item.id}:${item.support}`), `${path}.capabilities`);
}

// Validation creates a detached JSON-only copy and never supplies unknown values.
export function normalizeDeviceDescriptor(input) {
  const device = copyJson(input);
  validateValue(device, DEVICE_SCHEMA);
  unique(device.classifications, '$.classifications');
  unique(device.transports || [], '$.transports');
  unique(device.channels.map(channel => channel.id), '$.channels');
  unique(device.capabilities.map(item => `${item.id}:${item.support}`), '$.capabilities');
  device.channels.forEach((channel, index) => validateChannel(channel, `$.channels[${index}]`));
  for (const item of device.classificationProvenance || []) if (!device.classifications.includes(item.classification)) throw new TypeError('$.classificationProvenance: classification is not declared');
  return device;
}

export function parseDeviceDescriptor(json) {
  if (typeof json !== 'string') throw new TypeError('descriptor JSON must be a string');
  return normalizeDeviceDescriptor(JSON.parse(json));
}

export function serializeDeviceDescriptor(device) {
  return JSON.stringify(normalizeDeviceDescriptor(device));
}
