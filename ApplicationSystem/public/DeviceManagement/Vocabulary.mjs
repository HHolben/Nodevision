// Nodevision/ApplicationSystem/public/DeviceManagement/Vocabulary.mjs
// This module defines stable, extensible device classifications, capabilities, and permission operation identifiers.

// Stable identifiers use lower-case dotted paths; providers own their namespace.
const groups = {
  human: ['keyboard', 'keypad', 'pointing', 'digitizer', 'stylus', 'motion-controller', 'game-controller', 'haptic', 'button', 'switch', 'knob', 'slider'],
  audio: ['input', 'output', 'microphone', 'speaker', 'headphones', 'interface', 'midi-instrument'],
  optical: ['video-input', 'camera', 'document-scanner', 'lidar', 'display', 'projector', 'indicator-lamp'],
  measurement: ['oscilloscope', 'multimeter', 'logic-analyzer', 'function-generator', 'arbitrary-waveform-generator', 'data-acquisition', 'power-supply', 'electronic-load', 'environmental-sensor', 'electrical-sensor', 'mechanical-sensor', 'optical-sensor'],
  embedded: ['microcontroller', 'plc', 'single-board-computer', 'gpio-controller'],
  mechatronic: ['motor', 'motor-controller', 'servo', 'robotic-manipulator', 'robotic-vehicle', 'positioning-system', 'manufacturing-machine', 'process-control', 'actuator'],
  storage: [], communication: [], expansion: [], unclassified: []
};

export const CLASSIFICATIONS = Object.freeze(Object.entries(groups).flatMap(([group, items]) =>
  [`device.${group}`, ...items.map(item => `device.${group}.${item}`)]));

export const CAPABILITIES = Object.freeze([
  'discovery.enumerate', 'inspection.describe', 'monitoring.status', 'monitoring.events',
  'acquisition.scalar', 'acquisition.discrete', 'acquisition.sampled-signal',
  'acquisition.image', 'acquisition.video', 'acquisition.spatial',
  'transmission.scalar', 'transmission.discrete', 'transmission.events',
  'generation.sampled-signal', 'configuration.modify', 'command.execute', 'actuation.control'
]);

export const PERMISSION_OPERATIONS = Object.freeze([
  'discovery', 'inspection', 'acquisition', 'monitoring', 'transmission',
  'generation', 'configuration', 'command', 'actuation', 'firmware-modification', 'subscribe', 'enable-output'
]);

// A custom identifier must include a provider-owned namespace and a local name.
export const IDENTIFIER_PATTERN = /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/;
